import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import {
  runJSInBrowser,
  runOnCodeX,
  runOnPiston,
  runOnWandbox,
  runPythonInBrowser,
} from './executors';
import type {
  ExecutorContext,
  PyodideInstance,
  PyodideRefLike,
  RunStats,
} from './executors';
import type { LanguageKey } from './languages';

interface Harness {
  ctx: ExecutorContext;
  setOutput: Mock<(value: string) => void>;
  setError: Mock<(value: string) => void>;
  setRunStats: Mock<(value: RunStats) => void>;
  setIsPyodideLoading: Mock<(value: boolean) => void>;
  pyodideRef: PyodideRefLike;
}

function createHarness(overrides: Partial<ExecutorContext> = {}): Harness {
  const setOutput = vi.fn<(value: string) => void>();
  const setError = vi.fn<(value: string) => void>();
  const setRunStats = vi.fn<(value: RunStats) => void>();
  const setIsPyodideLoading = vi.fn<(value: boolean) => void>();
  const pyodideRef: PyodideRefLike = { current: null };

  const ctx: ExecutorContext = {
    code: "console.log('default');",
    langKey: 'javascript',
    fileSystem: [
      { path: 'main.js', content: "console.log('default');", type: 'file' },
    ],
    activeFilePath: 'main.js',
    stdin: '',
    pistonEndpoint: 'https://piston.example/api/execute',
    pistonToken: '',
    pyodideRef,
    setIsPyodideLoading,
    setOutput,
    setError,
    setRunStats,
    ...overrides,
  };

  return {
    ctx,
    setOutput,
    setError,
    setRunStats,
    setIsPyodideLoading,
    pyodideRef,
  };
}

type FetchMock = Mock<
  (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
>;

function stubFetch(): FetchMock {
  const fetchMock = vi.fn<
    (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
  >();

  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function parseJsonBody<T>(init: RequestInit | undefined): T {
  if (typeof init?.body !== 'string') {
    throw new Error('Expected a JSON string request body');
  }

  return JSON.parse(init.body) as T;
}

function headersOf(init: RequestInit | undefined): Record<string, string> {
  if (!init?.headers) {
    return {};
  }

  return init.headers as unknown as Record<string, string>;
}

function formBodyOf(init: RequestInit | undefined): URLSearchParams {
  if (!(init?.body instanceof URLSearchParams)) {
    throw new Error('Expected a URLSearchParams request body');
  }

  return init.body;
}

function lastStatsCall(harness: Harness): RunStats {
  const call = harness.setRunStats.mock.calls.at(-1);

  if (!call) {
    throw new Error('setRunStats was never called');
  }

  return call[0];
}

function silenceConsole() {
  return {
    log: vi.spyOn(console, 'log').mockImplementation(() => undefined),
    error: vi.spyOn(console, 'error').mockImplementation(() => undefined),
    warn: vi.spyOn(console, 'warn').mockImplementation(() => undefined),
    info: vi.spyOn(console, 'info').mockImplementation(() => undefined),
  };
}

interface WandboxRequestBody {
  compiler: string;
  code: string;
  codes: { file: string; code: string }[];
  stdin: string;
  'compiler-option-raw': string;
  'runtime-option-raw': string;
  save: boolean;
}

interface PistonRequestBody {
  language: string;
  version: string;
  files: { name: string; content: string }[];
  stdin: string;
}

type PythonHandler = (code: string) => unknown;

function createFakePyodide(handler: PythonHandler): {
  pyodide: PyodideInstance;
  runPythonAsync: Mock<(code: string) => Promise<unknown>>;
} {
  const runPythonAsync = vi.fn<(code: string) => Promise<unknown>>(
    async (code: string) => handler(code),
  );
  const pyodide: PyodideInstance = { runPythonAsync };

  return { pyodide, runPythonAsync };
}

function makePythonHandler(options: {
  stdout?: unknown;
  stderr?: unknown;
  userCode?: string;
  failUserCodeWith?: Error;
}): PythonHandler {
  return (code: string) => {
    if (code.includes('import sys')) {
      return undefined;
    }
    if (code === '_stdout_buf.getvalue()') {
      return options.stdout ?? '';
    }
    if (code === '_stderr_buf.getvalue()') {
      return options.stderr ?? '';
    }
    if (
      options.failUserCodeWith &&
      options.userCode !== undefined &&
      code === options.userCode
    ) {
      throw options.failUserCodeWith;
    }

    return undefined;
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete window.loadPyodide;
});

describe('runJSInBrowser', () => {
  it('captures console.log lines into output and reports success', () => {
    const harness = createHarness({
      code: "console.log('hello'); console.log('world', 42);",
    });
    const spies = silenceConsole();

    runJSInBrowser(harness.ctx);

    expect(console.log).toBe(spies.log);
    expect(harness.setOutput).toHaveBeenCalledTimes(1);
    expect(harness.setOutput).toHaveBeenCalledWith('hello\nworld 42');
    expect(harness.setError).not.toHaveBeenCalled();

    const stats = lastStatsCall(harness);
    expect(stats.success).toBe(true);
    expect(stats.stage).toBe('Browser Execution');
    expect(stats.version).toBe('V8 (Local Browser)');
    expect(typeof stats.timeMs).toBe('number');
  });

  it('formats object and array arguments as pretty JSON', () => {
    const harness = createHarness({
      code: 'console.log({ a: 1 }); console.log([1, 2]);',
    });

    silenceConsole();
    runJSInBrowser(harness.ctx);

    expect(harness.setOutput).toHaveBeenCalledWith(
      '{\n  "a": 1\n}\n[\n  1,\n  2\n]',
    );
    expect(harness.setError).not.toHaveBeenCalled();
  });

  it('routes warn/info to output with prefixes and error to setError', () => {
    const harness = createHarness({
      code: [
        "console.warn('careful');",
        "console.info('note');",
        "console.error('bad');",
        "console.log('ok');",
      ].join('\n'),
    });

    silenceConsole();
    runJSInBrowser(harness.ctx);

    expect(harness.setOutput).toHaveBeenCalledWith(
      '[WARN] careful\n[INFO] note\nok',
    );
    expect(harness.setError).toHaveBeenCalledWith('bad');

    const stats = lastStatsCall(harness);
    expect(stats.success).toBe(false);
    expect(stats.stage).toBe('Browser Execution');
  });

  it('captures a thrown error and restores every console method', () => {
    const harness = createHarness({
      code: "throw new Error('boom');",
    });
    const spies = silenceConsole();

    runJSInBrowser(harness.ctx);

    expect(console.log).toBe(spies.log);
    expect(console.error).toBe(spies.error);
    expect(console.warn).toBe(spies.warn);
    expect(console.info).toBe(spies.info);
    expect(harness.setOutput).not.toHaveBeenCalled();
    expect(harness.setError).toHaveBeenCalledWith(
      expect.stringContaining('boom'),
    );

    const stats = lastStatsCall(harness);
    expect(stats.success).toBe(false);
    expect(stats.stage).toBe('Browser Execution Runtime');
    expect(stats.version).toBe('V8 (Local Browser)');
  });

  it('reports a syntax error through the error path and restores console', () => {
    const harness = createHarness({
      code: 'const broken = ;',
    });
    const spies = silenceConsole();

    runJSInBrowser(harness.ctx);

    expect(console.log).toBe(spies.log);
    expect(console.error).toBe(spies.error);
    expect(harness.setOutput).not.toHaveBeenCalled();
    expect(harness.setError).toHaveBeenCalledWith(
      expect.stringContaining('SyntaxError'),
    );
    expect(lastStatsCall(harness).stage).toBe('Browser Execution Runtime');
    expect(lastStatsCall(harness).success).toBe(false);
  });

  it('reports empty output and success for code that logs nothing', () => {
    const harness = createHarness({ code: '' });

    silenceConsole();
    runJSInBrowser(harness.ctx);

    expect(harness.setOutput).toHaveBeenCalledWith('');
    expect(harness.setError).not.toHaveBeenCalled();
    expect(lastStatsCall(harness).success).toBe(true);
  });
});

describe('runPythonInBrowser with a cached Pyodide instance', () => {
  it('runs setup with stdin lines, then user code, then reads stdout', async () => {
    const fake = createFakePyodide(
      makePythonHandler({ stdout: 'hi\n', stderr: '' }),
    );
    const pyodideRef: PyodideRefLike = { current: fake.pyodide };
    const harness = createHarness({
      code: 'print("hi")',
      stdin: 'Alice\n42',
      pyodideRef,
    });

    await runPythonInBrowser(harness.ctx);

    const seenCode = fake.runPythonAsync.mock.calls.map((call) => call[0]);
    expect(seenCode[0]).toContain('import sys');
    expect(seenCode[0]).toContain('builtins.input = _mock_input');
    expect(seenCode[0]).toContain('["Alice","42"]');
    expect(seenCode[1]).toBe('print("hi")');
    expect(seenCode[2]).toBe('_stdout_buf.getvalue()');
    expect(seenCode[3]).toBe('_stderr_buf.getvalue()');

    expect(harness.setIsPyodideLoading).not.toHaveBeenCalled();
    expect(harness.setOutput).toHaveBeenLastCalledWith('hi\n');
    expect(harness.setError).not.toHaveBeenCalled();

    const stats = lastStatsCall(harness);
    expect(stats.success).toBe(true);
    expect(stats.stage).toBe('Execution');
    expect(stats.version).toBe('Pyodide 0.25 (Browser)');
    expect(typeof stats.timeMs).toBe('number');
  });

  it('treats empty stdin as an empty input list in the setup code', async () => {
    const fake = createFakePyodide(
      makePythonHandler({ stdout: '', stderr: '' }),
    );
    const harness = createHarness({
      code: 'pass',
      stdin: '',
      pyodideRef: { current: fake.pyodide },
    });

    await runPythonInBrowser(harness.ctx);

    expect(fake.runPythonAsync.mock.calls[0][0]).toContain('_input_lines = []');
  });

  it('surfaces buffered stderr on completion and marks the run failed', async () => {
    const fake = createFakePyodide(
      makePythonHandler({ stdout: 'partial out', stderr: 'warn text\n' }),
    );
    const harness = createHarness({
      code: 'print("x")',
      pyodideRef: { current: fake.pyodide },
    });

    await runPythonInBrowser(harness.ctx);

    expect(harness.setOutput).toHaveBeenLastCalledWith('partial out');
    expect(harness.setError).toHaveBeenCalledWith('warn text\n');

    const stats = lastStatsCall(harness);
    expect(stats.success).toBe(false);
    expect(stats.stage).toBe('Execution');
  });

  it('prefers buffered stderr when the user code raises', async () => {
    const fake = createFakePyodide(
      makePythonHandler({
        stdout: 'ignored',
        stderr: 'Traceback: bad division',
        userCode: '1/0',
        failUserCodeWith: new Error('internal pyodide failure'),
      }),
    );
    const harness = createHarness({
      code: '1/0',
      pyodideRef: { current: fake.pyodide },
    });

    await runPythonInBrowser(harness.ctx);

    const seenCode = fake.runPythonAsync.mock.calls.map((call) => call[0]);
    expect(seenCode).not.toContain('_stdout_buf.getvalue()');
    expect(harness.setError).toHaveBeenCalledWith('Traceback: bad division');
    expect(harness.setOutput).toHaveBeenLastCalledWith('Executing...');

    const stats = lastStatsCall(harness);
    expect(stats.success).toBe(false);
    expect(stats.stage).toBe('Runtime Error');
    expect(stats.version).toBe('Pyodide (Browser)');
  });

  it('falls back to the thrown message when buffered stderr is empty', async () => {
    const fake = createFakePyodide(
      makePythonHandler({
        stdout: '',
        stderr: '',
        userCode: 'raise ValueError("nope")',
        failUserCodeWith: new Error('py boom'),
      }),
    );
    const harness = createHarness({
      code: 'raise ValueError("nope")',
      pyodideRef: { current: fake.pyodide },
    });

    await runPythonInBrowser(harness.ctx);

    expect(harness.setError).toHaveBeenCalledWith('py boom');
    expect(lastStatsCall(harness).stage).toBe('Runtime Error');
  });

  it('treats non-string buffer results as empty strings', async () => {
    const fake = createFakePyodide(
      makePythonHandler({ stdout: 42, stderr: null }),
    );
    const harness = createHarness({
      code: 'pass',
      pyodideRef: { current: fake.pyodide },
    });

    await runPythonInBrowser(harness.ctx);

    expect(harness.setOutput).toHaveBeenLastCalledWith('');
    expect(harness.setError).not.toHaveBeenCalled();
    expect(lastStatsCall(harness).success).toBe(true);
  });
});

describe('runPythonInBrowser loading paths', () => {
  it('loads through window.loadPyodide and caches the instance in the ref', async () => {
    const fake = createFakePyodide(
      makePythonHandler({ stdout: 'loaded\n', stderr: '' }),
    );
    const loadPyodide = vi.fn<
      (options: { indexURL: string }) => Promise<PyodideInstance>
    >(async () => fake.pyodide);
    window.loadPyodide = loadPyodide;

    const pyodideRef: PyodideRefLike = { current: null };
    const harness = createHarness({
      code: 'print("loaded")',
      pyodideRef,
    });

    await runPythonInBrowser(harness.ctx);

    expect(loadPyodide).toHaveBeenCalledTimes(1);
    expect(loadPyodide).toHaveBeenCalledWith({
      indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.25.1/full/',
    });
    expect(pyodideRef.current).toBe(fake.pyodide);
    expect(
      harness.setIsPyodideLoading.mock.calls.map((call) => call[0]),
    ).toEqual([true, false]);
    expect(harness.setOutput).toHaveBeenLastCalledWith('loaded\n');
  });

  it('reports a load rejection as a runtime load error', async () => {
    const loadPyodide = vi.fn<
      (options: { indexURL: string }) => Promise<PyodideInstance>
    >(async () => {
      throw new Error('cdn unreachable');
    });
    window.loadPyodide = loadPyodide;

    const pyodideRef: PyodideRefLike = { current: null };
    const harness = createHarness({ code: 'pass', pyodideRef });

    await runPythonInBrowser(harness.ctx);

    expect(pyodideRef.current).toBeNull();
    expect(harness.setError).toHaveBeenCalledWith(
      'Failed to initialize Python runtime:\ncdn unreachable',
    );
    expect(harness.setIsPyodideLoading).toHaveBeenLastCalledWith(false);

    const stats = lastStatsCall(harness);
    expect(stats.success).toBe(false);
    expect(stats.stage).toBe('Runtime Load Error');
    expect(stats.version).toBe('Pyodide');
  });

  it('reports a nullish loaded instance as a failed initialization', async () => {
    const loadPyodide = vi.fn<
      (options: { indexURL: string }) => Promise<PyodideInstance>
    >(async () => null as unknown as PyodideInstance);
    window.loadPyodide = loadPyodide;

    const harness = createHarness({ code: 'pass' });

    await runPythonInBrowser(harness.ctx);

    expect(harness.setError).toHaveBeenCalledWith(
      'Failed to initialize Python runtime:\nPyodide runtime failed to initialize',
    );
    expect(lastStatsCall(harness).stage).toBe('Runtime Load Error');
  });

  it('injects the CDN script tag when loadPyodide is not yet present', async () => {
    const harness = createHarness({ code: 'pass' });

    const runPromise = runPythonInBrowser(harness.ctx);
    const script = document.querySelector<HTMLScriptElement>(
      'script[src="https://cdn.jsdelivr.net/pyodide/v0.25.1/full/pyodide.js"]',
    );

    expect(script).not.toBeNull();
    script?.dispatchEvent(new Event('error'));
    await runPromise;

    expect(harness.setError).toHaveBeenCalledWith(
      'Failed to initialize Python runtime:\nUnknown error',
    );
    expect(lastStatsCall(harness).stage).toBe('Runtime Load Error');
    script?.remove();
  });
});

describe('runOnWandbox', () => {
  it('posts the active file to the Wandbox endpoint and reports its output', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        program_output: 'cpp out\n',
        program_error: '',
        compiler_error: '',
        status: '0',
      }),
    );
    const harness = createHarness({
      langKey: 'cpp',
      fileSystem: [
        { path: 'main.cpp', content: 'cpp code', type: 'file' },
      ],
      activeFilePath: 'main.cpp',
      stdin: '7\n',
    });

    await runOnWandbox(harness.ctx);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://wandbox.org/api/compile.json');
    expect(init?.method).toBe('POST');
    expect(headersOf(init)).toEqual({ 'Content-Type': 'application/json' });

    const body = parseJsonBody<WandboxRequestBody>(init);
    expect(body.compiler).toBe('gcc-13.2.0');
    expect(body.code).toBe('cpp code');
    expect(body.codes).toEqual([]);
    expect(body.stdin).toBe('7\n');
    expect(body['compiler-option-raw']).toBe('-w');
    expect(body['runtime-option-raw']).toBe('');
    expect(body.save).toBe(false);

    expect(harness.setOutput).toHaveBeenCalledWith('cpp out\n');
    expect(harness.setError).not.toHaveBeenCalled();
    expect(harness.setRunStats).toHaveBeenCalledWith({
      success: true,
      stage: 'Execution',
      version: 'Wandbox / gcc-13.2.0',
    });
  });

  it('sends the active file as primary code and the rest as secondary codes', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ program_output: 'ok', status: '0' }),
    );
    const harness = createHarness({
      langKey: 'c',
      fileSystem: [
        { path: 'src', type: 'folder' },
        { path: 'helper.c', content: 'helper code', type: 'file' },
        { path: 'other.c', content: 'primary code', type: 'file' },
      ],
      activeFilePath: 'other.c',
    });

    await runOnWandbox(harness.ctx);

    const body = parseJsonBody<WandboxRequestBody>(
      fetchMock.mock.calls[0][1],
    );
    expect(body.compiler).toBe('gcc-13.2.0-c');
    expect(body.code).toBe('primary code');
    expect(body.codes).toEqual([
      { file: 'helper.c', code: 'helper code' },
    ]);
  });

  it('wraps Java sources in a prog entry point and ships the real file second', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ program_output: 'java out', status: '0' }),
    );
    const harness = createHarness({
      langKey: 'java',
      fileSystem: [
        { path: 'Main.java', content: 'java primary', type: 'file' },
        { path: 'Extra.java', content: 'extra code', type: 'file' },
      ],
      activeFilePath: 'Main.java',
    });

    await runOnWandbox(harness.ctx);

    const body = parseJsonBody<WandboxRequestBody>(
      fetchMock.mock.calls[0][1],
    );
    expect(body.compiler).toBe('openjdk-jdk-21+35');
    expect(body.code).toBe(
      'class prog { public static void main(String[] args) { try { Main.main(args); } catch (Exception e) { e.printStackTrace(); } } }',
    );
    expect(body.codes).toEqual([
      { file: 'Extra.java', code: 'extra code' },
      { file: 'Main.java', code: 'java primary' },
    ]);
    expect(harness.setOutput).toHaveBeenCalledWith('java out');
  });

  it('treats compiler output with no stdout and a nonzero status as a compilation failure', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        program_output: '',
        program_error: '',
        compiler_error: 'main.cpp:1: error: expected semicolon',
        status: '1',
      }),
    );
    const harness = createHarness({
      langKey: 'cpp',
      fileSystem: [{ path: 'main.cpp', content: 'bad code', type: 'file' }],
      activeFilePath: 'main.cpp',
    });

    await runOnWandbox(harness.ctx);

    expect(harness.setOutput).not.toHaveBeenCalled();
    expect(harness.setError).toHaveBeenCalledWith(
      'main.cpp:1: error: expected semicolon',
    );
    expect(harness.setRunStats).toHaveBeenCalledWith({
      success: false,
      stage: 'Compilation',
      version: 'Wandbox / gcc',
    });
  });

  it('shows compiler warnings alongside output when the program ran', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        program_output: 'ran\n',
        program_error: '',
        compiler_error: 'warning: unused variable',
        status: '0',
      }),
    );
    const harness = createHarness({
      langKey: 'cpp',
      fileSystem: [{ path: 'main.cpp', content: 'code', type: 'file' }],
      activeFilePath: 'main.cpp',
    });

    await runOnWandbox(harness.ctx);

    expect(harness.setOutput).toHaveBeenCalledWith('ran\n');
    expect(harness.setError).toHaveBeenCalledWith('warning: unused variable');
    expect(lastStatsCall(harness).success).toBe(true);
    expect(lastStatsCall(harness).stage).toBe('Execution');
  });

  it('joins compiler warnings and runtime errors when both are present', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        program_output: 'partial',
        program_error: 'runtime bad',
        compiler_error: 'compile warn',
        status: '1',
      }),
    );
    const harness = createHarness({
      langKey: 'cpp',
      fileSystem: [{ path: 'main.cpp', content: 'code', type: 'file' }],
      activeFilePath: 'main.cpp',
    });

    await runOnWandbox(harness.ctx);

    expect(harness.setOutput).toHaveBeenCalledWith('partial');
    expect(harness.setError).toHaveBeenCalledWith(
      'compile warn\nruntime bad',
    );
    expect(lastStatsCall(harness).success).toBe(false);
  });

  it('reports a runtime error with a nonzero status and no compiler error', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        program_output: '',
        program_error: 'segfault',
        compiler_error: '',
        status: '139',
      }),
    );
    const harness = createHarness({
      langKey: 'cpp',
      fileSystem: [{ path: 'main.cpp', content: 'code', type: 'file' }],
      activeFilePath: 'main.cpp',
    });

    await runOnWandbox(harness.ctx);

    expect(harness.setOutput).toHaveBeenCalledWith('');
    expect(harness.setError).toHaveBeenCalledWith('segfault');
    expect(lastStatsCall(harness).success).toBe(false);
    expect(lastStatsCall(harness).stage).toBe('Execution');
  });

  it('defaults a missing status field to a successful exit', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ program_output: 'no status field' }),
    );
    const harness = createHarness({
      langKey: 'python',
      fileSystem: [{ path: 'main.py', content: 'pass', type: 'file' }],
      activeFilePath: 'main.py',
    });

    await runOnWandbox(harness.ctx);

    expect(harness.setOutput).toHaveBeenCalledWith('no status field');
    expect(lastStatsCall(harness).success).toBe(true);
    expect(lastStatsCall(harness).version).toBe('Wandbox / cpython-3.12.0');
  });

  it('falls back to CodeX when Wandbox answers with an HTTP error', async () => {
    const fetchMock = stubFetch();
    fetchMock
      .mockResolvedValueOnce(new Response('oops', { status: 500 }))
      .mockResolvedValueOnce(
        jsonResponse({ output: 'codex out', error: '' }),
      );
    const harness = createHarness({
      langKey: 'cpp',
      code: 'cpp code',
      fileSystem: [{ path: 'main.cpp', content: 'cpp code', type: 'file' }],
      activeFilePath: 'main.cpp',
      stdin: '2\n',
    });

    await runOnWandbox(harness.ctx);

    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      'https://wandbox.org/api/compile.json',
      'https://api.codex.jaagrav.in',
    ]);

    const fallbackBody = formBodyOf(fetchMock.mock.calls[1][1]);
    expect(fallbackBody.get('code')).toBe('cpp code');
    expect(fallbackBody.get('language')).toBe('cpp');
    expect(fallbackBody.get('input')).toBe('2\n');

    expect(harness.setOutput).toHaveBeenCalledWith('codex out');
    expect(lastStatsCall(harness).success).toBe(true);
    expect(lastStatsCall(harness).version).toBe('CodeX (fallback)');
  });

  it('falls back to CodeX when the Wandbox request rejects', async () => {
    const fetchMock = stubFetch();
    fetchMock
      .mockRejectedValueOnce(new Error('wandbox down'))
      .mockResolvedValueOnce(jsonResponse({ output: 'fallback out' }));
    const harness = createHarness({
      langKey: 'cpp',
      fileSystem: [{ path: 'main.cpp', content: 'code', type: 'file' }],
      activeFilePath: 'main.cpp',
    });

    await runOnWandbox(harness.ctx);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(harness.setOutput).toHaveBeenCalledWith('fallback out');
    expect(lastStatsCall(harness).version).toBe('CodeX (fallback)');
  });

  it('reports the missing-compiler guard without sending a request', async () => {
    const fetchMock = stubFetch();
    const harness = createHarness({
      langKey: 'rust' as unknown as LanguageKey,
    });

    await runOnWandbox(harness.ctx);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(harness.setError).toHaveBeenCalledWith(
      'No Wandbox compiler found for this language.',
    );
    expect(harness.setRunStats).not.toHaveBeenCalled();
  });
});

describe('runOnCodeX', () => {
  it('posts form fields and reports a v2-style output result', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ output: 'hello\n', error: '' }),
    );
    const harness = createHarness({
      langKey: 'javascript',
      code: 'console.log(1);',
      stdin: 'typed input',
    });

    await runOnCodeX(harness.ctx);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.codex.jaagrav.in');
    expect(init?.method).toBe('POST');
    expect(headersOf(init)).toEqual({
      'Content-Type': 'application/x-www-form-urlencoded',
    });

    const body = formBodyOf(init);
    expect(body.get('code')).toBe('console.log(1);');
    expect(body.get('language')).toBe('js');
    expect(body.get('input')).toBe('typed input');

    expect(harness.setOutput).toHaveBeenCalledWith('hello\n');
    expect(harness.setError).not.toHaveBeenCalled();
    expect(harness.setRunStats).toHaveBeenCalledWith({
      success: true,
      stage: 'Execution',
      version: 'CodeX Cloud',
    });
  });

  it('reports the error string alongside partial output in a v2 response', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ output: 'partial', error: 'oops' }),
    );
    const harness = createHarness({ langKey: 'cpp', code: 'code' });

    await runOnCodeX(harness.ctx);

    expect(harness.setOutput).toHaveBeenCalledWith('partial');
    expect(harness.setError).toHaveBeenCalledWith('oops');
    expect(lastStatsCall(harness).success).toBe(false);
  });

  it('reads the legacy success/data shape when output and error are absent', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ success: true, data: 'legacy-data' }),
    );
    const harness = createHarness({
      langKey: 'python',
      code: 'print(1)',
      stdin: '',
    });

    await runOnCodeX(harness.ctx);

    const body = formBodyOf(fetchMock.mock.calls[0][1]);
    expect(body.get('language')).toBe('py');
    expect(body.get('code')).toBe('print(1)');

    expect(harness.setOutput).toHaveBeenCalledWith('legacy-data');
    expect(harness.setError).not.toHaveBeenCalled();
    expect(lastStatsCall(harness).success).toBe(true);
    expect(lastStatsCall(harness).version).toBe('CodeX Cloud');
  });

  it('reports a cloud failure when the response carries no result', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(jsonResponse({ success: false }));
    const harness = createHarness({ langKey: 'cpp', code: 'code' });

    await runOnCodeX(harness.ctx);

    expect(harness.setError).toHaveBeenCalledWith(
      'All cloud engines are currently unavailable.\n\n' +
        'Tried: Wandbox → CodeX\n' +
        'Last error: Execution returned no result',
    );
    expect(harness.setRunStats).toHaveBeenCalledWith({
      success: false,
      stage: 'Cloud Error',
      version: 'CodeX',
    });
  });

  it('uses the combined-engine version label on failure when already falling back', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(new Response('down', { status: 503 }));
    const harness = createHarness({
      langKey: 'cpp',
      code: 'code',
      isFallback: true,
    });

    await runOnCodeX(harness.ctx);

    expect(harness.setError).toHaveBeenCalledWith(
      expect.stringContaining('CodeX returned HTTP 503'),
    );
    expect(lastStatsCall(harness).version).toBe('Wandbox+CodeX');
    expect(lastStatsCall(harness).stage).toBe('Cloud Error');
  });

  it('falls back to browser JavaScript when the CodeX request rejects', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockRejectedValueOnce(new Error('codex down'));
    const harness = createHarness({
      langKey: 'javascript',
      code: 'console.log("browser fallback");',
    });
    const spies = silenceConsole();

    await runOnCodeX(harness.ctx);

    expect(console.log).toBe(spies.log);
    expect(harness.setOutput).toHaveBeenCalledWith('browser fallback');

    const stats = lastStatsCall(harness);
    expect(stats.stage).toBe('Browser Execution');
    expect(stats.version).toBe('V8 (Local Browser)');
  });

  it('falls back to Pyodide for Python when the CodeX request rejects', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockRejectedValueOnce(new Error('codex down'));
    const fake = createFakePyodide(
      makePythonHandler({ stdout: 'py fallback\n', stderr: '' }),
    );
    const harness = createHarness({
      langKey: 'python',
      code: 'print("py fallback")',
      pyodideRef: { current: fake.pyodide },
    });

    await runOnCodeX(harness.ctx);

    expect(harness.setOutput).toHaveBeenLastCalledWith('py fallback\n');
    expect(lastStatsCall(harness).version).toBe('Pyodide 0.25 (Browser)');
  });

  it('reports the rejection message when no browser fallback applies', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockRejectedValueOnce(new Error('socket reset'));
    const harness = createHarness({ langKey: 'cpp', code: 'code' });

    await runOnCodeX(harness.ctx);

    expect(harness.setError).toHaveBeenCalledWith(
      expect.stringContaining('Last error: socket reset'),
    );
    expect(lastStatsCall(harness).stage).toBe('Cloud Error');
    expect(lastStatsCall(harness).success).toBe(false);
  });
});

describe('runOnPiston', () => {
  it('posts only file entries and reports a successful run', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        version: '3.12.0',
        run: { code: 0, stdout: 'piston out\n', stderr: '', signal: null },
      }),
    );
    const harness = createHarness({
      langKey: 'python',
      fileSystem: [
        { path: 'main.py', content: 'print(1)', type: 'file' },
        { path: 'pkg', type: 'folder' },
        { path: 'helper.py', content: 'x = 1', type: 'file' },
      ],
      stdin: 'hello stdin',
      pistonToken: '',
    });

    await runOnPiston(harness.ctx);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://piston.example/api/execute');
    expect(init?.method).toBe('POST');
    expect(headersOf(init)).toEqual({ 'Content-Type': 'application/json' });

    const body = parseJsonBody<PistonRequestBody>(init);
    expect(body.language).toBe('py');
    expect(body.version).toBe('*');
    expect(body.files).toEqual([
      { name: 'main.py', content: 'print(1)' },
      { name: 'helper.py', content: 'x = 1' },
    ]);
    expect(body.stdin).toBe('hello stdin');

    expect(harness.setOutput).toHaveBeenCalledWith('piston out\n');
    expect(harness.setError).not.toHaveBeenCalled();
    expect(harness.setRunStats).toHaveBeenCalledWith({
      success: true,
      stage: 'Execution',
      code: 0,
      signal: null,
      version: '3.12.0',
    });
  });

  it('sends a trimmed bearer token when one is configured', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        version: '20.2.0',
        run: { code: 0, stdout: '', stderr: '', signal: null },
      }),
    );
    const harness = createHarness({
      langKey: 'javascript',
      pistonToken: '  secret-token  ',
    });

    await runOnPiston(harness.ctx);

    const headers = headersOf(fetchMock.mock.calls[0][1]);
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers.Authorization).toBe('Bearer secret-token');

    const body = parseJsonBody<PistonRequestBody>(
      fetchMock.mock.calls[0][1],
    );
    expect(body.language).toBe('js');
  });

  it('omits the authorization header for a whitespace-only token', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        run: { code: 0, stdout: '', stderr: '', signal: null },
      }),
    );
    const harness = createHarness({ pistonToken: '   ' });

    await runOnPiston(harness.ctx);

    const headers = headersOf(fetchMock.mock.calls[0][1]);
    expect('Authorization' in headers).toBe(false);
  });

  it('prefers compile stderr and skips output on a compile failure', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        compile: { code: 1, stderr: 'gcc: error', output: 'other text' },
        run: { code: 0, stdout: 'should not surface', stderr: '' },
      }),
    );
    const harness = createHarness({
      langKey: 'cpp',
      fileSystem: [{ path: 'main.cpp', content: 'bad', type: 'file' }],
      activeFilePath: 'main.cpp',
    });

    await runOnPiston(harness.ctx);

    expect(harness.setOutput).not.toHaveBeenCalled();
    expect(harness.setError).toHaveBeenCalledWith('gcc: error');
    expect(harness.setRunStats).toHaveBeenCalledWith({
      success: false,
      stage: 'Compilation',
      code: 1,
    });
  });

  it('falls back to compile output when compile stderr is absent', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ compile: { code: 2, output: 'compile output text' } }),
    );
    const harness = createHarness({ langKey: 'cpp' });

    await runOnPiston(harness.ctx);

    expect(harness.setError).toHaveBeenCalledWith('compile output text');
    expect(lastStatsCall(harness).code).toBe(2);
    expect(lastStatsCall(harness).stage).toBe('Compilation');
  });

  it('uses a default message when a compile failure carries no text', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ compile: { code: 3 } }),
    );
    const harness = createHarness({ langKey: 'cpp' });

    await runOnPiston(harness.ctx);

    expect(harness.setError).toHaveBeenCalledWith('Compilation failed');
    expect(lastStatsCall(harness).code).toBe(3);
  });

  it('surfaces run stderr, stdout, exit code, and signal together', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        version: '21',
        run: {
          code: 1,
          stdout: 'partial out',
          stderr: 'runtime exploded',
          signal: 'SIGABRT',
        },
      }),
    );
    const harness = createHarness({ langKey: 'java' });

    await runOnPiston(harness.ctx);

    expect(harness.setError).toHaveBeenCalledWith('runtime exploded');
    expect(harness.setOutput).toHaveBeenCalledWith('partial out');
    expect(harness.setRunStats).toHaveBeenCalledWith({
      success: false,
      stage: 'Execution',
      code: 1,
      signal: 'SIGABRT',
      version: '21',
    });
  });

  it('reports a missing run result without recording run stats', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(jsonResponse({ version: '1.0' }));
    const harness = createHarness({ langKey: 'python' });

    await runOnPiston(harness.ctx);

    expect(harness.setError).toHaveBeenCalledWith(
      'No execution result returned from standard runner.',
    );
    expect(harness.setRunStats).not.toHaveBeenCalled();
    expect(harness.setOutput).not.toHaveBeenCalled();
  });

  it('reports a 401 as an authentication error before generic HTTP handling', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 401));
    const harness = createHarness();

    await runOnPiston(harness.ctx);

    expect(harness.setError).toHaveBeenCalledWith(
      'Unauthorized (401):\n' +
        'The execution server at "https://piston.example/api/execute" requires authentication.\n\n' +
        'Please provide a valid token in the settings panel.',
    );
    expect(harness.setRunStats).toHaveBeenCalledWith({
      success: false,
      stage: 'Authentication Error',
      code: 401,
    });
    expect(harness.setOutput).not.toHaveBeenCalled();
  });

  it('wraps a non-OK status in the connection-error message', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockResolvedValueOnce(new Response('boom', { status: 500 }));
    const harness = createHarness();

    await runOnPiston(harness.ctx);

    expect(harness.setError).toHaveBeenCalledWith(
      'Connection Error:\n' +
        'Failed to reach code execution server at: "https://piston.example/api/execute"\n\n' +
        'Details: Execution server returned status code 500',
    );
    expect(harness.setRunStats).not.toHaveBeenCalled();
  });

  it('wraps a rejected request in the connection-error message', async () => {
    const fetchMock = stubFetch();
    fetchMock.mockRejectedValueOnce(new Error('dns failed'));
    const harness = createHarness();

    await runOnPiston(harness.ctx);

    expect(harness.setError).toHaveBeenCalledWith(
      'Connection Error:\n' +
        'Failed to reach code execution server at: "https://piston.example/api/execute"\n\n' +
        'Details: dns failed',
    );
    expect(harness.setRunStats).not.toHaveBeenCalled();
  });
});
