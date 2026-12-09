import { describe, expect, it } from 'vitest';
import {
  LANGUAGES,
  LANGUAGE_ICONS,
  WANDBOX_COMPILERS,
} from './languages';
import type { LanguageKey } from './languages';

const LANGUAGE_KEYS: LanguageKey[] = [
  'c',
  'cpp',
  'java',
  'javascript',
  'python',
];

describe('language registry', () => {
  it('registers every language key in all three registries', () => {
    for (const key of LANGUAGE_KEYS) {
      expect(LANGUAGES[key]).toBeDefined();
      expect(LANGUAGE_ICONS[key]).not.toBe('');
      expect(WANDBOX_COMPILERS[key]).not.toBe('');
    }

    expect(Object.keys(LANGUAGES).sort()).toEqual(
      [...LANGUAGE_KEYS].sort(),
    );
    expect(Object.keys(LANGUAGE_ICONS).sort()).toEqual(
      [...LANGUAGE_KEYS].sort(),
    );
    expect(Object.keys(WANDBOX_COMPILERS).sort()).toEqual(
      [...LANGUAGE_KEYS].sort(),
    );
  });

  it('gives every language a non-empty name, file name, and template', () => {
    for (const key of LANGUAGE_KEYS) {
      const config = LANGUAGES[key];

      expect(config.name.trim()).not.toBe('');
      expect(config.fileName.trim()).not.toBe('');
      expect(config.template.trim()).not.toBe('');
      expect(config.monacoLang.trim()).not.toBe('');
      expect(config.codexLang.trim()).not.toBe('');
    }
  });

  it('exposes the expected display names and file names', () => {
    expect(LANGUAGES.c).toMatchObject({ name: 'C', fileName: 'main.c' });
    expect(LANGUAGES.cpp).toMatchObject({
      name: 'C++',
      fileName: 'main.cpp',
    });
    expect(LANGUAGES.java).toMatchObject({
      name: 'Java',
      fileName: 'Main.java',
    });
    expect(LANGUAGES.javascript).toMatchObject({
      name: 'JavaScript',
      fileName: 'main.js',
    });
    expect(LANGUAGES.python).toMatchObject({
      name: 'Python',
      fileName: 'main.py',
    });
  });

  it('exposes the expected short icons', () => {
    expect(LANGUAGE_ICONS).toEqual({
      c: 'C',
      cpp: 'C++',
      java: 'JAVA',
      javascript: 'JS',
      python: 'PY',
    });
  });

  it('pins the Wandbox compiler ids', () => {
    expect(WANDBOX_COMPILERS).toEqual({
      c: 'gcc-13.2.0-c',
      cpp: 'gcc-13.2.0',
      java: 'openjdk-jdk-21+35',
      javascript: 'nodejs-20.2.0',
      python: 'cpython-3.12.0',
    });
  });

  it('maps monaco and codex language ids per language', () => {
    expect(LANGUAGES.c).toMatchObject({
      monacoLang: 'c',
      codexLang: 'c',
    });
    expect(LANGUAGES.cpp).toMatchObject({
      monacoLang: 'cpp',
      codexLang: 'cpp',
    });
    expect(LANGUAGES.java).toMatchObject({
      monacoLang: 'java',
      codexLang: 'java',
    });
    expect(LANGUAGES.javascript).toMatchObject({
      monacoLang: 'javascript',
      codexLang: 'js',
    });
    expect(LANGUAGES.python).toMatchObject({
      monacoLang: 'python',
      codexLang: 'py',
    });
  });

  it('seeds the C template with a stdio main program', () => {
    const template = LANGUAGES.c.template;

    expect(template).toContain('#include <stdio.h>');
    expect(template).toContain('int main()');
    expect(template).toContain('printf(');
    expect(template).toContain('return 0;');
  });

  it('seeds the C++ template with an iostream main program', () => {
    const template = LANGUAGES.cpp.template;

    expect(template).toContain('#include <iostream>');
    expect(template).toContain('using namespace std;');
    expect(template).toContain('int main()');
    expect(template).toContain('cout <<');
    expect(template).toContain('endl');
    expect(template).toContain('return 0;');
  });

  it('seeds the Java template with a Main class and entry point', () => {
    const template = LANGUAGES.java.template;

    expect(template).toContain('public class Main');
    expect(template).toContain('public static void main(String[] args)');
    expect(template).toContain('System.out.println(');
  });

  it('seeds the JavaScript template with a console.log call', () => {
    const template = LANGUAGES.javascript.template;

    expect(template).toContain('console.log(');
    expect(template).toContain('"Welcome to the Playground!"');
  });

  it('seeds the Python template with a print call', () => {
    const template = LANGUAGES.python.template;

    expect(template).toContain('print(');
    expect(template).toContain('"Welcome to the Playground!"');
  });
});
