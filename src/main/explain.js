// Explains common errors in plain words, by matching the message. Each entry gives what went wrong and what to try.
const RULES = {
  python: [
    [/IndentationError: expected an indented block/, 'Missing indent', 'The line after a colon (:) must be moved right, usually by four spaces, to show it belongs to that if, loop or function.'],
    [/IndentationError: unexpected indent/, 'Unexpected indent', 'This line is moved right but nothing above it starts a block. Line it up with the code around it.'],
    [/IndentationError|TabError/, 'Spacing problem', 'The spaces at the start of the lines do not line up. Use four spaces for each level, and the same on every line of a block.'],
    [/SyntaxError: expected ':'/, 'Missing colon', 'Lines starting with if, elif, else, for, while, def and class end with a colon (:).'],
    [/SyntaxError: unterminated string literal|EOL while scanning/, 'Unclosed text', 'A string starts with a quote but never ends. Add the closing quote on the same line.'],
    [/SyntaxError: '\(' was never closed|unexpected EOF/, 'Unclosed bracket', 'A bracket ( is opened but never closed. Count the brackets on that line.'],
    [/SyntaxError: invalid syntax\. Maybe you meant '==' or ':='/, 'Use == to compare', 'Inside a condition, compare with ==. A single = stores a value.'],
    [/SyntaxError/, 'Python cannot read this line', 'Something is out of place: often a missing bracket, quote, comma or colon. Look at the marked line and the one above it.'],
    [/NameError: name '(\w+)' is not defined/, 'Unknown name: $1', 'Python does not know "$1". Check the spelling and capitals, make sure the variable is created before this line, and put quotes around text.'],
    [/TypeError: can only concatenate str \(not "(\w+)"\) to str/, 'Text plus a number', 'You added a $1 to a string. Turn the number into text with str(...), or use an f-string.'],
    [/TypeError: unsupported operand type\(s\) for ([^:]+): 'int' and 'str'|'str' and 'int'/, 'Number and text mixed', 'One side is a number and the other is text. input() always gives text: wrap it in int(...).'],
    [/TypeError: '(\w+)' object is not callable/, 'Not a function', 'You used brackets after something that is a $1, not a function. Did a variable get the same name as a function?'],
    [/TypeError: (\w+)\(\) missing (\d+) required positional argument/, 'Missing argument', '$1 needs more values between its brackets than you gave it.'],
    [/TypeError/, 'Wrong type', 'An operation got a kind of value it cannot use, such as text where a number was needed.'],
    [/ValueError: invalid literal for int\(\) with base 10: '(.*)'/, 'Not a whole number', 'int() was given "$1", which is not a whole number. Check the input, or use float() for decimals.'],
    [/ValueError/, 'Wrong value', 'The type is right, but the value is not usable here.'],
    [/IndexError: (list|string) index out of range/, 'Past the end', 'You asked for a position the $1 does not have. Positions start at 0, so the last one is len(...) - 1.'],
    [/KeyError: (.*)/, 'Missing key', 'The dictionary has no key $1. Check the spelling, or use .get(key, default).'],
    [/ZeroDivisionError/, 'Divided by zero', 'A number was divided by 0. Check the value before dividing.'],
    [/AttributeError: '(\w+)' object has no attribute '(\w+)'/, 'No such method', 'A $1 has no "$2". Check the spelling, and what type the value really is.'],
    [/RecursionError/, 'Endless self-calls', 'A function keeps calling itself. Make sure there is a case where it stops.'],
    [/EOFError/, 'No more input', 'The program asked for input, but there was none left. Add lines to the Input box.'],
  ],
  javascript: [
    [/ReferenceError: (\w+) is not defined/, 'Unknown name: $1', 'JavaScript does not know "$1". Check the spelling and capitals, declare it with let or const, and put text in quotes.'],
    [/ReferenceError: Cannot access '(\w+)' before initialization/, 'Used too early', '"$1" is used above the line that creates it. Move the let/const line higher.'],
    [/TypeError: Assignment to constant variable/, 'Changing a const', 'A const cannot get a new value. Use let if it needs to change.'],
    [/TypeError: Cannot read properties of (undefined|null)/, 'Nothing there', 'You used a property of a value that is $1. The variable may not be set yet, or an index is past the end.'],
    [/TypeError: (\S+) is not a function/, 'Not a function', '$1 is not a function. Check the spelling, and whether the method exists on this type.'],
    [/TypeError/, 'Wrong type', 'An operation got a kind of value it cannot use.'],
    [/SyntaxError: Unexpected end of input/, 'Unclosed block', 'A { or ( is never closed. Count the braces and brackets.'],
    [/SyntaxError: missing \) after argument list/, 'Missing bracket', 'A function call is missing its closing ). Check commas and quotes too.'],
    [/SyntaxError: Invalid or unexpected token/, 'Strange character', 'There is a character JavaScript does not expect, often an unclosed quote.'],
    [/SyntaxError: Identifier '(\w+)' has already been declared/, 'Declared twice', '"$1" is created twice with let or const. Remove the second let/const.'],
    [/SyntaxError/, 'JavaScript cannot read this', 'Something is out of place: often a missing bracket, brace, quote or comma.'],
    [/RangeError: Maximum call stack/, 'Endless self-calls', 'A function keeps calling itself. Make sure there is a case where it stops.'],
  ],
  csharp: [
    [/CS1002/, 'Missing semicolon', 'Each statement ends with a semicolon (;). Add one at the end of the marked line, or the line above.'],
    [/CS1513|CS1514/, 'Missing brace', 'A { is never closed with }, or the other way round. Every opening brace needs a closing one.'],
    [/CS1026/, 'Missing bracket', 'A ( is never closed. Count the brackets on that line.'],
    [/CS1010/, 'Unclosed text', 'A string starts with " but does not end on the same line.'],
    [/CS0103: The name '(\w+)' does not exist/, 'Unknown name: $1', 'C# does not know "$1". Check the spelling and capitals, and declare the variable before using it.'],
    [/CS0029: Cannot implicitly convert type '([\w.]+)' to '([\w.]+)'/, 'Wrong type', 'A $1 cannot be stored in a $2 directly. To turn text into a number use int.Parse(...); to turn a number into text use .ToString().'],
    [/CS0266/, 'Possible loss of data', 'This conversion could lose information, such as a double into an int. Cast it: (int)value.'],
    [/CS0019/, 'Operator does not fit', 'This operator cannot be used with these two types.'],
    [/CS0165: Use of unassigned local variable '(\w+)'/, 'No value yet', '"$1" is used before it gets a value. Give it a starting value.'],
    [/CS0161/, 'Missing return', 'Not every path through this method returns a value. Add a return at the end.'],
    [/CS0117|CS1061: '([\w.<>]+)' does not contain a definition for '(\w+)'/, 'No such member', '$1 has no "$2". Check the spelling and capitals: C# methods start with a capital, like ToUpper.'],
    [/CS0246/, 'Unknown type', 'C# does not know this type. Check the spelling, or add the right using line at the top, such as using System.Collections.Generic;'],
    [/CS1525|CS1003/, 'Unexpected symbol', 'Something is out of place on this line, often a missing bracket, comma or semicolon nearby.'],
    [/FormatException/, 'Not a number', 'Parse was given text that is not a number. Check the input.'],
    [/DivideByZeroException/, 'Divided by zero', 'A whole number was divided by 0. Check the value before dividing.'],
    [/IndexOutOfRangeException|ArgumentOutOfRangeException/, 'Past the end', 'An index is outside the array or list. Indexes start at 0, so the last is Length - 1 (or Count - 1).'],
    [/NullReferenceException/, 'Nothing there', 'You used something that is null. Often ReadLine() returned null because the input ran out.'],
    [/KeyNotFoundException/, 'Missing key', 'The dictionary has no such key. Check with ContainsKey first.'],
  ],
  cpp: [
    [/expected ';'/, 'Missing semicolon', 'Each statement ends with a semicolon (;). Add one at the end of the marked line, or the line above.'],
    [/'(\w+)' was not declared in this scope.*?did you mean 'std::(\w+)'|'(cout|cin|endl|string|vector)' was not declared/, 'Missing std::', 'This lives in the std namespace. Write std:: before it, or add using namespace std; below the includes.'],
    [/'(\w+)' was not declared in this scope/, 'Unknown name: $1', 'C++ does not know "$1". Check the spelling, declare it before use, and #include the right header.'],
    [/expected '\}' at end of input|expected declaration before '\}'/, 'Unbalanced braces', 'A { is never closed with }, or there is one } too many.'],
    [/'(\w+)' is not a member of 'std'.*?#include <(\w+)>|is defined in header '<(\w+)>'/, 'Missing include', 'You need an #include line at the top for this. The compiler suggests which one.'],
    [/no match for 'operator(<<|>>|\+|==)'/, 'Operator does not fit', 'There is no $1 for these types, for example printing a whole vector with <<. Print the items in a loop.'],
    [/invalid conversion from|cannot convert/, 'Wrong type', 'A value of one type is used where another is needed.'],
    [/missing terminating " character/, 'Unclosed text', 'A string starts with " but does not end on the same line.'],
    [/expected '\)'/, 'Missing bracket', 'A ( is never closed. Count the brackets on that line.'],
    [/redeclaration of|conflicting declaration/, 'Declared twice', 'The same name is declared twice in the same block.'],
    [/no return statement|control reaches end of non-void/, 'Missing return', 'This function should return a value on every path.'],
    [/access violation|used memory it does not own/, 'Memory error', 'The program read or wrote memory it should not: often an index past the end of an array, vector or string.'],
  ],
};

const fill = (text, m) => text.replace(/\$(\d)/g, (_, i) => m[Number(i)] ?? '');

function explain(lang, error) {
  if (!error?.message) return null;
  if (error.kind === 'timeout') return { title: 'Ran too long', text: 'The program did not finish in time. Look for a loop whose condition never becomes false, or a read that waits for input you did not give.' };
  for (const [pattern, title, text] of RULES[lang] ?? []) {
    const m = error.message.match(pattern);
    if (m) return { title: fill(title, m), text: fill(text, m) };
  }
  return null;
}

module.exports = { explain, RULES };
