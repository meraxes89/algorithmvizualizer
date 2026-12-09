import { beforeEach, describe, expect, it } from 'vitest';
import { registerCompletions } from './completions';
import type { MonacoLike } from './completions';

type Provider = Parameters<
  MonacoLike['languages']['registerCompletionItemProvider']
>[1];
type Suggestion = ReturnType<Provider['provideCompletionItems']>['suggestions'][number];

interface CapturedRegistration {
  language: string;
  provider: Provider;
}

const KIND_SNIPPET = 1001;
const KIND_KEYWORD = 1002;
const KIND_FUNCTION = 1003;
const INSERT_AS_SNIPPET = 4;

function createFakeMonaco(): {
  monaco: MonacoLike;
  registrations: CapturedRegistration[];
} {
  const registrations: CapturedRegistration[] = [];

  const monaco: MonacoLike = {
    languages: {
      CompletionItemKind: {
        Snippet: KIND_SNIPPET,
        Keyword: KIND_KEYWORD,
        Function: KIND_FUNCTION,
      },
      CompletionItemInsertTextRule: {
        InsertAsSnippet: INSERT_AS_SNIPPET,
      },
      registerCompletionItemProvider: (
        language: string,
        provider: Provider,
      ) => {
        registrations.push({ language, provider });
        return { dispose: () => undefined };
      },
    },
  };

  return { monaco, registrations };
}

function suggestionsFor(
  registrations: CapturedRegistration[],
  language: string,
): Suggestion[] {
  const registration = registrations.find(
    (entry) => entry.language === language,
  );

  if (!registration) {
    throw new Error(`No provider registered for ${language}`);
  }

  return registration.provider.provideCompletionItems().suggestions;
}

function labelsFor(
  registrations: CapturedRegistration[],
  language: string,
): string[] {
  return suggestionsFor(registrations, language).map((item) => item.label);
}

describe('registerCompletions', () => {
  let registrations: CapturedRegistration[];

  beforeEach(() => {
    const fake = createFakeMonaco();

    registerCompletions(fake.monaco);
    registrations = fake.registrations;
  });

  it('registers providers for cpp, c, java, python, and javascript in order', () => {
    expect(registrations.map((entry) => entry.language)).toEqual([
      'cpp',
      'c',
      'java',
      'python',
      'javascript',
    ]);
  });

  it('uses the implemented trigger characters per language', () => {
    const triggers = new Map(
      registrations.map((entry) => [
        entry.language,
        entry.provider.triggerCharacters,
      ]),
    );

    expect(triggers.get('cpp')).toEqual(['#', '<', '.', ':']);
    expect(triggers.get('c')).toEqual(['#', '<', '.']);
    expect(triggers.get('java')).toEqual(['.', '@']);
    expect(triggers.get('python')).toEqual(['.']);
    expect(triggers.get('javascript')).toEqual(['.']);
  });

  it('returns non-empty, well-formed suggestions for every language', () => {
    for (const registration of registrations) {
      const suggestions =
        registration.provider.provideCompletionItems().suggestions;

      expect(
        suggestions.length,
        `${registration.language} suggestions`,
      ).toBeGreaterThan(0);

      for (const item of suggestions) {
        expect(typeof item.label).toBe('string');
        expect(item.label).not.toBe('');
        expect(typeof item.insertText).toBe('string');
        expect(item.insertText).not.toBe('');
        expect(typeof item.detail).toBe('string');
        expect([
          KIND_SNIPPET,
          KIND_KEYWORD,
          KIND_FUNCTION,
        ]).toContain(item.kind);
      }
    }
  });

  it('propagates snippet/function insert rules and plain keyword inserts', () => {
    for (const registration of registrations) {
      const suggestions =
        registration.provider.provideCompletionItems().suggestions;

      expect(
        suggestions.some((item) => item.kind === KIND_SNIPPET),
        `${registration.language} has snippet items`,
      ).toBe(true);
      expect(
        suggestions.some((item) => item.kind === KIND_KEYWORD),
        `${registration.language} has keyword items`,
      ).toBe(true);
      expect(
        suggestions.some((item) => item.kind === KIND_FUNCTION),
        `${registration.language} has function items`,
      ).toBe(true);

      for (const item of suggestions) {
        if (item.kind === KIND_KEYWORD) {
          expect(item.insertText).toBe(item.label);
          expect(item.insertTextRules).toBeUndefined();
        } else {
          expect(item.insertTextRules).toBe(INSERT_AS_SNIPPET);
        }
      }
    }
  });

  it('offers C++ boilerplate, container, stream, and library items', () => {
    const labels = labelsFor(registrations, 'cpp');
    const suggestions = suggestionsFor(registrations, 'cpp');

    expect(labels[0]).toContain('#include <bits/stdc++.h>');
    expect(suggestions[0].insertText).toContain('#include <bits/stdc++.h>');
    expect(labels).toContain('for loop');
    expect(labels).toContain('cout <<');
    expect(labels).toContain('cin >>');
    expect(labels).toContain('vector');
    expect(labels).toContain('sort');
    expect(labels).toContain('push_back');
    expect(labels).toContain('endl');

    const forLoop = suggestions.find((item) => item.label === 'for loop');
    expect(forLoop?.insertText).toContain('${1:i}');
    expect(forLoop?.detail).toBe('for loop');

    const pushBack = suggestions.find(
      (item) => item.label === 'push_back',
    );
    expect(pushBack?.kind).toBe(KIND_FUNCTION);
    expect(pushBack?.insertText).toBe('push_back(${1:val})');
  });

  it('offers C stdio, loop, and string.h items', () => {
    const labels = labelsFor(registrations, 'c');
    const suggestions = suggestionsFor(registrations, 'c');

    expect(labels).toContain('main');
    expect(labels).toContain('printf');
    expect(labels).toContain('scanf');
    expect(labels).toContain('for loop');
    expect(labels).toContain('strlen');
    expect(labels).toContain('memset');

    const main = suggestions.find((item) => item.label === 'main');
    expect(main?.insertText).toContain('#include <stdio.h>');
    expect(main?.insertText).toContain('int main()');
    expect(main?.detail).toBe('C main template');
  });

  it('offers Java main-class, IO, collection, and Math items', () => {
    const labels = labelsFor(registrations, 'java');
    const suggestions = suggestionsFor(registrations, 'java');

    expect(labels).toContain('main class');
    expect(labels).toContain('System.out.println');
    expect(labels).toContain('Scanner');
    expect(labels).toContain('ArrayList');
    expect(labels).toContain('HashMap');
    expect(labels).toContain('Math.max');
    expect(labels).toContain('public');

    const mainClass = suggestions.find(
      (item) => item.label === 'main class',
    );
    expect(mainClass?.insertText).toContain('public class Main');
    expect(mainClass?.insertText).toContain(
      'public static void main(String[] args)',
    );
  });

  it('offers Python loop, def, input, collections, and builtin items', () => {
    const labels = labelsFor(registrations, 'python');
    const suggestions = suggestionsFor(registrations, 'python');

    expect(labels).toContain('for loop');
    expect(labels).toContain('def');
    expect(labels).toContain('class');
    expect(labels).toContain('print');
    expect(labels).toContain('heapq');
    expect(labels).toContain('deque');
    expect(labels).toContain('len');
    expect(labels).toContain('isinstance');

    const def = suggestions.find((item) => item.label === 'def');
    expect(def?.kind).toBe(KIND_SNIPPET);
    expect(def?.insertText).toContain('def ${1:name}(${2:params}):');

    const input = suggestions.find((item) => item.label === 'input');
    expect(input?.insertText).toBe('${1:n} = int(input())');
  });

  it('offers JavaScript loop, function, Promise, and builtin items', () => {
    const labels = labelsFor(registrations, 'javascript');
    const suggestions = suggestionsFor(registrations, 'javascript');

    expect(labels).toContain('for loop');
    expect(labels).toContain('for...of');
    expect(labels).toContain('arrow function');
    expect(labels).toContain('Promise');
    expect(labels).toContain('console.log');
    expect(labels).toContain('JSON.stringify');
    expect(labels).toContain('const');

    const consoleLog = suggestions.find(
      (item) => item.label === 'console.log',
    );
    expect(consoleLog?.insertText).toBe('console.log(${1:value});');

    const stringify = suggestions.find(
      (item) => item.label === 'JSON.stringify',
    );
    expect(stringify?.kind).toBe(KIND_FUNCTION);
    expect(stringify?.insertText).toContain('JSON.stringify(');
  });
});
