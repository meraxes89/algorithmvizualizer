// Minimal local surface of the Monaco API used below (the `monaco`
// object passed in by `@monaco-editor/react`'s `onMount`): the two
// enum-like objects and `registerCompletionItemProvider` with a
// `provideCompletionItems` that returns `{ suggestions }`. The real
// Monaco `CompletionItem` also requires a `range`, which this file
// has never supplied, so the full `monaco-editor` types are
// deliberately not imported here.
interface MonacoCompletionItem {
  label: string;
  kind: number;
  insertText: string;
  insertTextRules?: number;
  detail?: string;
  documentation?: string;
}

interface MonacoCompletionProvider {
  triggerCharacters?: string[];
  provideCompletionItems: () => { suggestions: MonacoCompletionItem[] };
}

export interface MonacoLike {
  languages: {
    CompletionItemKind: {
      Snippet: number;
      Keyword: number;
      Function: number;
    };
    CompletionItemInsertTextRule: {
      InsertAsSnippet: number;
    };
    registerCompletionItemProvider: (
      language: string,
      provider: MonacoCompletionProvider,
    ) => unknown;
  };
}

export function registerCompletions(monaco: MonacoLike) {
  const { CompletionItemKind, CompletionItemInsertTextRule } = monaco.languages;

  const snippetItem = (label: string, insertText: string, detail: string, doc: string): MonacoCompletionItem => ({
    label,
    kind: CompletionItemKind.Snippet,
    insertText,
    insertTextRules: CompletionItemInsertTextRule.InsertAsSnippet,
    detail,
    documentation: doc,
  });
  const kwItem = (label: string, detail: string): MonacoCompletionItem => ({
    label,
    kind: CompletionItemKind.Keyword,
    insertText: label,
    detail,
  });
  const fnItem = (label: string, insertText: string, detail: string): MonacoCompletionItem => ({
    label,
    kind: CompletionItemKind.Function,
    insertText,
    insertTextRules: CompletionItemInsertTextRule.InsertAsSnippet,
    detail,
  });

  // ── C++ ───────────────────────────────────────────────────
  monaco.languages.registerCompletionItemProvider('cpp', {
    triggerCharacters: ['#', '<', '.', ':'],
    provideCompletionItems: () => ({
      suggestions: [
        snippetItem('#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n\t${1}\n\treturn 0;\n}', '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n\t${1}\n\treturn 0;\n}', 'C++ main template', 'Full C++ boilerplate'),
        snippetItem('for loop', 'for (int ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n\t${3}\n}', 'for loop', 'Basic for loop'),
        snippetItem('for range', 'for (auto& ${1:x} : ${2:container}) {\n\t${3}\n}', 'range-based for', 'Range-based for loop'),
        snippetItem('while', 'while (${1:condition}) {\n\t${2}\n}', 'while loop', ''),
        snippetItem('if', 'if (${1:condition}) {\n\t${2}\n}', 'if statement', ''),
        snippetItem('if-else', 'if (${1:condition}) {\n\t${2}\n} else {\n\t${3}\n}', 'if-else', ''),
        snippetItem('function', '${1:returnType} ${2:name}(${3:params}) {\n\t${4}\n}', 'function definition', ''),
        snippetItem('vector', 'vector<${1:int}> ${2:v};', 'vector declaration', ''),
        snippetItem('map', 'map<${1:string}, ${2:int}> ${3:m};', 'map declaration', ''),
        snippetItem('unordered_map', 'unordered_map<${1:string}, ${2:int}> ${3:mp};', 'unordered_map', ''),
        snippetItem('set', 'set<${1:int}> ${2:s};', 'set', ''),
        snippetItem('pair', 'pair<${1:int}, ${2:int}> ${3:p};', 'pair', ''),
        snippetItem('priority_queue (max)', 'priority_queue<${1:int}> ${2:pq};', 'max heap', ''),
        snippetItem('priority_queue (min)', 'priority_queue<${1:int}, vector<${1:int}>, greater<${1:int}>> ${2:pq};', 'min heap', ''),
        snippetItem('stack', 'stack<${1:int}> ${2:st};', 'stack', ''),
        snippetItem('queue', 'queue<${1:int}> ${2:q};', 'queue', ''),
        snippetItem('sort', 'sort(${1:v}.begin(), ${1:v}.end());', 'sort vector', ''),
        snippetItem('binary search', 'binary_search(${1:v}.begin(), ${1:v}.end(), ${2:target})', 'binary_search', ''),
        snippetItem('lower_bound', 'lower_bound(${1:v}.begin(), ${1:v}.end(), ${2:val})', 'lower_bound', ''),
        snippetItem('upper_bound', 'upper_bound(${1:v}.begin(), ${1:v}.end(), ${2:val})', 'upper_bound', ''),
        snippetItem('lambda', '[${1:&}](${2:auto x}) { return ${3:x}; }', 'lambda', ''),
        snippetItem('cin >>',  'cin >> ${1:var};', 'read input', ''),
        snippetItem('cout <<', 'cout << ${1:val} << endl;', 'print output', ''),
        snippetItem('string', 'string ${1:s};', 'string', ''),
        snippetItem('auto', 'auto ${1:var} = ${2:value};', 'auto', ''),
        snippetItem('struct', 'struct ${1:Name} {\n\t${2:int x, y;}\n};', 'struct', ''),
        snippetItem('class', 'class ${1:Name} {\npublic:\n\t${2}\n};', 'class', ''),
        snippetItem('switch', 'switch (${1:var}) {\n\tcase ${2:val}:\n\t\t${3}\n\t\tbreak;\n\tdefault:\n\t\tbreak;\n}', 'switch-case', ''),
        snippetItem('ternary', '${1:condition} ? ${2:then} : ${3:else}', 'ternary operator', ''),
        kwItem('int', 'keyword'), kwItem('long long', 'keyword'), kwItem('double', 'keyword'),
        kwItem('float', 'keyword'), kwItem('bool', 'keyword'), kwItem('char', 'keyword'),
        kwItem('void', 'keyword'), kwItem('return', 'keyword'), kwItem('const', 'keyword'),
        kwItem('nullptr', 'keyword'), kwItem('true', 'keyword'), kwItem('false', 'keyword'),
        kwItem('endl', 'C++ stream manipulator'), kwItem('INT_MAX', 'limits'), kwItem('INT_MIN', 'limits'),
        kwItem('LLONG_MAX', 'limits'), kwItem('LLONG_MIN', 'limits'),
        fnItem('push_back', 'push_back(${1:val})', 'vector push_back'),
        fnItem('pop_back', 'pop_back()', 'vector pop_back'),
        fnItem('size', 'size()', 'container size'),
        fnItem('empty', 'empty()', 'container empty'),
        fnItem('find', 'find(${1:val})', 'find in container'),
        fnItem('insert', 'insert(${1:pos}, ${2:val})', 'insert'),
        fnItem('erase', 'erase(${1:pos})', 'erase'),
        fnItem('max', 'max(${1:a}, ${2:b})', 'max of two values'),
        fnItem('min', 'min(${1:a}, ${2:b})', 'min of two values'),
        fnItem('abs', 'abs(${1:x})', 'absolute value'),
        fnItem('sqrt', 'sqrt(${1:x})', 'square root'),
        fnItem('pow', 'pow(${1:base}, ${2:exp})', 'power'),
        fnItem('stoi', 'stoi(${1:s})', 'string to int'),
        fnItem('to_string', 'to_string(${1:n})', 'int to string'),
        fnItem('reverse', 'reverse(${1:v}.begin(), ${1:v}.end())', 'reverse container'),
        fnItem('accumulate', 'accumulate(${1:v}.begin(), ${1:v}.end(), ${2:0})', 'sum of elements'),
        fnItem('count', 'count(${1:v}.begin(), ${1:v}.end(), ${2:val})', 'count occurrences'),
        fnItem('unique', 'unique(${1:v}.begin(), ${1:v}.end())', 'remove consecutive duplicates'),
        fnItem('fill', 'fill(${1:v}.begin(), ${1:v}.end(), ${2:val})', 'fill with value'),
        fnItem('__gcd', '__gcd(${1:a}, ${2:b})', 'GCD (GCC builtin)'),
        fnItem('__builtin_popcount', '__builtin_popcount(${1:n})', 'count set bits'),
      ],
    }),
  });

  // ── C ─────────────────────────────────────────────────────
  monaco.languages.registerCompletionItemProvider('c', {
    triggerCharacters: ['#', '<', '.'],
    provideCompletionItems: () => ({
      suggestions: [
        snippetItem('main', '#include <stdio.h>\n\nint main() {\n\t${1}\n\treturn 0;\n}', 'C main template', ''),
        snippetItem('for loop', 'for (int ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n\t${3}\n}', 'for loop', ''),
        snippetItem('while', 'while (${1:condition}) {\n\t${2}\n}', 'while loop', ''),
        snippetItem('if', 'if (${1:condition}) {\n\t${2}\n}', 'if', ''),
        snippetItem('if-else', 'if (${1:condition}) {\n\t${2}\n} else {\n\t${3}\n}', 'if-else', ''),
        snippetItem('printf', 'printf("${1:%d}\\n", ${2:var});', 'printf', ''),
        snippetItem('scanf', 'scanf("${1:%d}", &${2:var});', 'scanf', ''),
        snippetItem('struct', 'struct ${1:Name} {\n\t${2:int x;}\n};', 'struct', ''),
        snippetItem('function', '${1:int} ${2:name}(${3:params}) {\n\t${4}\n\treturn ${5:0};\n}', 'function', ''),
        snippetItem('array', '${1:int} ${2:arr}[${3:100}];', 'array', ''),
        snippetItem('malloc', '${1:int}* ${2:ptr} = (${1:int}*)malloc(${3:n} * sizeof(${1:int}));', 'malloc', ''),
        snippetItem('switch', 'switch (${1:var}) {\n\tcase ${2:0}:\n\t\t${3}\n\t\tbreak;\n\tdefault:\n\t\tbreak;\n}', 'switch', ''),
        kwItem('int', ''), kwItem('float', ''), kwItem('double', ''), kwItem('char', ''),
        kwItem('void', ''), kwItem('return', ''), kwItem('const', ''), kwItem('NULL', ''),
        kwItem('sizeof', ''), kwItem('typedef', ''), kwItem('static', ''),
        fnItem('strlen', 'strlen(${1:s})', 'string length'),
        fnItem('strcpy', 'strcpy(${1:dst}, ${2:src})', 'string copy'),
        fnItem('strcmp', 'strcmp(${1:s1}, ${2:s2})', 'string compare'),
        fnItem('strcat', 'strcat(${1:dst}, ${2:src})', 'string concat'),
        fnItem('memset', 'memset(${1:ptr}, ${2:0}, ${3:n})', 'memset'),
        fnItem('memcpy', 'memcpy(${1:dst}, ${2:src}, ${3:n})', 'memcpy'),
        fnItem('abs', 'abs(${1:x})', 'absolute value'),
        fnItem('sqrt', 'sqrt(${1:x})', 'square root'),
        fnItem('pow', 'pow(${1:base}, ${2:exp})', 'power'),
      ],
    }),
  });

  // ── Java ──────────────────────────────────────────────────
  monaco.languages.registerCompletionItemProvider('java', {
    triggerCharacters: ['.', '@'],
    provideCompletionItems: () => ({
      suggestions: [
        snippetItem('main class', 'import java.util.*;\n\npublic class Main {\n\tpublic static void main(String[] args) {\n\t\t${1}\n\t}\n}', 'Java main class', ''),
        snippetItem('System.out.println', 'System.out.println(${1:value});', 'print line', ''),
        snippetItem('System.out.print', 'System.out.print(${1:value});', 'print', ''),
        snippetItem('Scanner', 'Scanner ${1:sc} = new Scanner(System.in);\nint ${2:n} = ${1:sc}.nextInt();', 'Scanner input', ''),
        snippetItem('for loop', 'for (int ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n\t${3}\n}', 'for loop', ''),
        snippetItem('for-each', 'for (${1:int} ${2:x} : ${3:arr}) {\n\t${4}\n}', 'enhanced for', ''),
        snippetItem('while', 'while (${1:condition}) {\n\t${2}\n}', 'while', ''),
        snippetItem('if', 'if (${1:condition}) {\n\t${2}\n}', 'if', ''),
        snippetItem('if-else', 'if (${1:condition}) {\n\t${2}\n} else {\n\t${3}\n}', 'if-else', ''),
        snippetItem('ArrayList', 'ArrayList<${1:Integer}> ${2:list} = new ArrayList<>();', 'ArrayList', ''),
        snippetItem('HashMap', 'HashMap<${1:String}, ${2:Integer}> ${3:map} = new HashMap<>();', 'HashMap', ''),
        snippetItem('HashSet', 'HashSet<${1:Integer}> ${2:set} = new HashSet<>();', 'HashSet', ''),
        snippetItem('PriorityQueue (min)', 'PriorityQueue<${1:Integer}> ${2:pq} = new PriorityQueue<>();', 'min heap', ''),
        snippetItem('PriorityQueue (max)', 'PriorityQueue<${1:Integer}> ${2:pq} = new PriorityQueue<>(Collections.reverseOrder());', 'max heap', ''),
        snippetItem('Arrays.sort', 'Arrays.sort(${1:arr});', 'sort array', ''),
        snippetItem('Collections.sort', 'Collections.sort(${1:list});', 'sort list', ''),
        snippetItem('method', 'public static ${1:void} ${2:name}(${3:params}) {\n\t${4}\n}', 'method', ''),
        snippetItem('class', 'public class ${1:Name} {\n\t${2}\n}', 'class', ''),
        snippetItem('interface', 'public interface ${1:Name} {\n\t${2}\n}', 'interface', ''),
        snippetItem('try-catch', 'try {\n\t${1}\n} catch (${2:Exception} e) {\n\t${3:e.printStackTrace();}\n}', 'try-catch', ''),
        snippetItem('switch', 'switch (${1:var}) {\n\tcase ${2:val}:\n\t\t${3}\n\t\tbreak;\n\tdefault:\n\t\tbreak;\n}', 'switch', ''),
        kwItem('public', ''), kwItem('private', ''), kwItem('protected', ''),
        kwItem('static', ''), kwItem('final', ''), kwItem('void', ''),
        kwItem('int', ''), kwItem('long', ''), kwItem('double', ''),
        kwItem('boolean', ''), kwItem('String', ''), kwItem('null', ''),
        kwItem('true', ''), kwItem('false', ''), kwItem('new', ''),
        kwItem('return', ''), kwItem('this', ''), kwItem('super', ''),
        fnItem('Math.max', 'Math.max(${1:a}, ${2:b})', 'max'),
        fnItem('Math.min', 'Math.min(${1:a}, ${2:b})', 'min'),
        fnItem('Math.abs', 'Math.abs(${1:x})', 'abs'),
        fnItem('Math.sqrt', 'Math.sqrt(${1:x})', 'sqrt'),
        fnItem('Math.pow', 'Math.pow(${1:base}, ${2:exp})', 'pow'),
        fnItem('String.valueOf', 'String.valueOf(${1:x})', 'to string'),
        fnItem('Integer.parseInt', 'Integer.parseInt(${1:s})', 'parse int'),
      ],
    }),
  });

  // ── Python ────────────────────────────────────────────────
  monaco.languages.registerCompletionItemProvider('python', {
    triggerCharacters: ['.'],
    provideCompletionItems: () => ({
      suggestions: [
        snippetItem('for loop', 'for ${1:i} in range(${2:n}):\n\t${3:pass}', 'for loop', ''),
        snippetItem('for enumerate', 'for ${1:i}, ${2:v} in enumerate(${3:lst}):\n\t${4:pass}', 'enumerate', ''),
        snippetItem('while', 'while ${1:condition}:\n\t${2:pass}', 'while loop', ''),
        snippetItem('if', 'if ${1:condition}:\n\t${2:pass}', 'if', ''),
        snippetItem('if-else', 'if ${1:condition}:\n\t${2:pass}\nelse:\n\t${3:pass}', 'if-else', ''),
        snippetItem('if-elif-else', 'if ${1:condition}:\n\t${2:pass}\nelif ${3:condition}:\n\t${4:pass}\nelse:\n\t${5:pass}', 'if-elif-else', ''),
        snippetItem('def', 'def ${1:name}(${2:params}):\n\t${3:pass}', 'function def', ''),
        snippetItem('class', 'class ${1:Name}:\n\tdef __init__(self${2:, args}):\n\t\t${3:pass}', 'class', ''),
        snippetItem('list comprehension', '[${1:expr} for ${2:x} in ${3:iterable}]', 'list comp', ''),
        snippetItem('dict comprehension', '{${1:k}: ${2:v} for ${1:k}, ${2:v} in ${3:items}}', 'dict comp', ''),
        snippetItem('lambda', 'lambda ${1:x}: ${2:x}', 'lambda', ''),
        snippetItem('try-except', 'try:\n\t${1:pass}\nexcept ${2:Exception} as e:\n\t${3:print(e)}', 'try-except', ''),
        snippetItem('with open', 'with open(${1:"file.txt"}, ${2:"r"}) as ${3:f}:\n\t${4:pass}', 'with open', ''),
        snippetItem('print', 'print(${1:value})', 'print', ''),
        snippetItem('input', '${1:n} = int(input())', 'read int input', ''),
        snippetItem('input list', '${1:a} = list(map(int, input().split()))', 'read list input', ''),
        snippetItem('defaultdict', 'from collections import defaultdict\n${1:d} = defaultdict(${2:int})', 'defaultdict', ''),
        snippetItem('Counter', 'from collections import Counter\n${1:c} = Counter(${2:lst})', 'Counter', ''),
        snippetItem('deque', 'from collections import deque\n${1:dq} = deque()', 'deque', ''),
        snippetItem('heapq', 'import heapq\nheapq.heapify(${1:lst})\nheapq.heappush(${1:lst}, ${2:val})\nheapq.heappop(${1:lst})', 'heapq', ''),
        snippetItem('sorted', 'sorted(${1:lst}, key=lambda ${2:x}: ${3:x}, reverse=${4:False})', 'sorted with key', ''),
        kwItem('def', ''), kwItem('class', ''), kwItem('return', ''),
        kwItem('import', ''), kwItem('from', ''), kwItem('as', ''),
        kwItem('True', ''), kwItem('False', ''), kwItem('None', ''),
        kwItem('and', ''), kwItem('or', ''), kwItem('not', ''),
        kwItem('in', ''), kwItem('is', ''), kwItem('pass', ''),
        kwItem('break', ''), kwItem('continue', ''), kwItem('global', ''),
        fnItem('len', 'len(${1:obj})', 'length'),
        fnItem('range', 'range(${1:start}, ${2:stop}, ${3:step})', 'range'),
        fnItem('map', 'map(${1:func}, ${2:iterable})', 'map'),
        fnItem('filter', 'filter(${1:func}, ${2:iterable})', 'filter'),
        fnItem('zip', 'zip(${1:a}, ${2:b})', 'zip'),
        fnItem('enumerate', 'enumerate(${1:lst})', 'enumerate'),
        fnItem('max', 'max(${1:iterable})', 'max'),
        fnItem('min', 'min(${1:iterable})', 'min'),
        fnItem('sum', 'sum(${1:iterable})', 'sum'),
        fnItem('abs', 'abs(${1:x})', 'abs'),
        fnItem('int', 'int(${1:x})', 'to int'),
        fnItem('str', 'str(${1:x})', 'to str'),
        fnItem('list', 'list(${1:iterable})', 'to list'),
        fnItem('dict', 'dict(${1:mapping})', 'to dict'),
        fnItem('set', 'set(${1:iterable})', 'to set'),
        fnItem('type', 'type(${1:obj})', 'type of'),
        fnItem('isinstance', 'isinstance(${1:obj}, ${2:type})', 'isinstance'),
        fnItem('print', 'print(${1:value}, sep="${2: }", end="${3:\\n}")', 'print full'),
      ],
    }),
  });

  // ── JavaScript ────────────────────────────────────────────
  monaco.languages.registerCompletionItemProvider('javascript', {
    triggerCharacters: ['.'],
    provideCompletionItems: () => ({
      suggestions: [
        snippetItem('for loop', 'for (let ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n\t${3}\n}', 'for loop', ''),
        snippetItem('for...of', 'for (const ${1:item} of ${2:iterable}) {\n\t${3}\n}', 'for...of', ''),
        snippetItem('for...in', 'for (const ${1:key} in ${2:obj}) {\n\t${3}\n}', 'for...in', ''),
        snippetItem('forEach', '${1:arr}.forEach((${2:item}) => {\n\t${3}\n});', 'forEach', ''),
        snippetItem('while', 'while (${1:condition}) {\n\t${2}\n}', 'while', ''),
        snippetItem('if', 'if (${1:condition}) {\n\t${2}\n}', 'if', ''),
        snippetItem('if-else', 'if (${1:condition}) {\n\t${2}\n} else {\n\t${3}\n}', 'if-else', ''),
        snippetItem('arrow function', 'const ${1:name} = (${2:params}) => {\n\t${3}\n};', 'arrow function', ''),
        snippetItem('async arrow', 'const ${1:name} = async (${2:params}) => {\n\t${3}\n};', 'async arrow', ''),
        snippetItem('function', 'function ${1:name}(${2:params}) {\n\t${3}\n}', 'function', ''),
        snippetItem('class', 'class ${1:Name} {\n\tconstructor(${2:params}) {\n\t\t${3}\n\t}\n}', 'class', ''),
        snippetItem('try-catch', 'try {\n\t${1}\n} catch (${2:err}) {\n\t${3:console.error(err);}\n}', 'try-catch', ''),
        snippetItem('Promise', 'new Promise((resolve, reject) => {\n\t${1}\n})', 'Promise', ''),
        snippetItem('fetch', 'const res = await fetch(${1:"url"});\nconst data = await res.json();', 'fetch', ''),
        snippetItem('map', '${1:arr}.map((${2:x}) => ${3:x})', 'Array.map', ''),
        snippetItem('filter', '${1:arr}.filter((${2:x}) => ${3:x})', 'Array.filter', ''),
        snippetItem('reduce', '${1:arr}.reduce((${2:acc}, ${3:x}) => ${4:acc + x}, ${5:0})', 'Array.reduce', ''),
        snippetItem('destructure array', 'const [${1:a}, ${2:b}] = ${3:arr};', 'array destructure', ''),
        snippetItem('destructure object', 'const { ${1:key} } = ${2:obj};', 'object destructure', ''),
        snippetItem('spread', '[...${1:arr1}, ...${2:arr2}]', 'spread', ''),
        snippetItem('ternary', '${1:condition} ? ${2:then} : ${3:else}', 'ternary', ''),
        snippetItem('console.log', 'console.log(${1:value});', 'log', ''),
        kwItem('const', ''), kwItem('let', ''), kwItem('var', ''),
        kwItem('return', ''), kwItem('null', ''), kwItem('undefined', ''),
        kwItem('true', ''), kwItem('false', ''), kwItem('typeof', ''),
        kwItem('instanceof', ''), kwItem('async', ''), kwItem('await', ''),
        kwItem('import', ''), kwItem('export', ''), kwItem('default', ''),
        fnItem('Math.max', 'Math.max(${1:a}, ${2:b})', 'max'),
        fnItem('Math.min', 'Math.min(${1:a}, ${2:b})', 'min'),
        fnItem('Math.abs', 'Math.abs(${1:x})', 'abs'),
        fnItem('Math.floor', 'Math.floor(${1:x})', 'floor'),
        fnItem('Math.ceil', 'Math.ceil(${1:x})', 'ceil'),
        fnItem('Math.round', 'Math.round(${1:x})', 'round'),
        fnItem('Math.sqrt', 'Math.sqrt(${1:x})', 'sqrt'),
        fnItem('Math.pow', 'Math.pow(${1:base}, ${2:exp})', 'pow'),
        fnItem('JSON.stringify', 'JSON.stringify(${1:obj}, null, 2)', 'to JSON string'),
        fnItem('JSON.parse', 'JSON.parse(${1:str})', 'parse JSON'),
        fnItem('parseInt', 'parseInt(${1:s}, ${2:10})', 'parse int'),
        fnItem('parseFloat', 'parseFloat(${1:s})', 'parse float'),
        fnItem('Array.from', 'Array.from(${1:iterable})', 'Array from'),
        fnItem('Object.keys', 'Object.keys(${1:obj})', 'object keys'),
        fnItem('Object.values', 'Object.values(${1:obj})', 'object values'),
        fnItem('Object.entries', 'Object.entries(${1:obj})', 'object entries'),
      ],
    }),
  });
}
