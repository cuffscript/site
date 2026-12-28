---
group: Getting started
summary: What CuffScript is, a first program, this IDE, running programs on your own computer
home: false
---

## What is CuffScript {#intro}

CuffScript is a small, interpreted programming language designed to be easy to read for people who are just starting out. Its code reads close to plain English: you declare a variable with its type (`number age = 25`), you give it a new value later with `=`, and every block of code opens with `do:` and closes with `end`. A few choices are deliberate, and you will meet them on every page of this guide:

- **Counting starts at 1.** The first item of a list and the first character of a text are at position `1`, and a slice includes both of its ends.
- **Patterns are readable.** Instead of regular-expression symbols such as `\d` or `\w`, you write bracket words like `[num]` and `[str]`.
- **Errors are meant to be handled.** `or_else` recovers from a statement that failed, and `fail` raises an error of your own.
- **The language is small on purpose.** There are no closures, no `==` (equality is written `is`) and no multiple inheritance. What does exist is described completely in this guide.

The guide is written to be read from top to bottom. Each page teaches one area, explains its rules, and then shows examples. Every example on these pages is run against the real engine when the site is built, so the output you see is the output you get.

## Your first program {#first-program}

A program is a text file of statements. The engine reads it from the top and runs one statement after another. `print(...)` writes its arguments to the output, separated by spaces, and ends the line.

```cuff
print("Hello, CuffScript!")
str name = "Ann"
print("Nice to meet you,", name)
```

```output
Hello, CuffScript!
Nice to meet you, Ann
```

Three things are worth noticing already. Each statement sits on its own line. Text is written between quotes. And `str name = "Ann"` creates a variable called `name` that holds a `str` (a piece of text); `print` can then use it like any other value.

## The shape of a program {#shape}

Most programs are built from the same few parts: variables, conditions, loops and functions. The example below uses all of them. You do not need to understand every word yet; read it once, because the following pages explain each part in detail.

```cuff
note: a function that says whether a number is even
func is_even(number n) do:
    return n % 2 is 0
end

number total = 0
loop repeat number i = 1 ~ 5 do:
    if is_even(i) do:
        total = total + i
    end
end
print("The even numbers from 1 to 5 add up to", total)
```

```output
The even numbers from 1 to 5 add up to 6
```

Read it like this. `func ... do:` starts a function and `end` finishes it. `number total = 0` creates a variable, and `total = total + i` gives it a new value. `loop repeat number i = 1 ~ 5 do:` runs its body once for each whole number from 1 to 5, with `i` holding the current one. `if ... do:` runs its body only when the condition is true. Every block is indented one level deeper than the line that opens it, and every block ends with its own `end`. A line that starts with `note:` is a comment that the engine ignores.

## Using this IDE {#ide-tour}

The IDE on this site runs the real CuffScript engine inside your browser, so there is nothing to install. These are its controls:

- **Run (Ctrl/Cmd + Enter)** runs the currently open tab as the entry point of the program.
- **Format (Shift + Alt + F)** lays the open file out in the house style, as the [`cufffmt`](/reference/cufffmt/) formatter does: four spaces per block, one space around operators and after commas. Only the spaces between words change, every line stays where it was, and Undo takes it back. A file with a syntax error is left as it is, and the status beside the buttons says why.
- **Enter** indents the next line for you: one level deeper after `do:` or an open bracket. Typing `end` or `else` brings the line back to its block, and **Tab** puts in four spaces.
- **Parameter hints** appear when you type the `(` of a call, for the built-in and library functions and for your own. **Ctrl + Shift + Space** opens the hint for the call the cursor is in, and Escape closes it.
- **Mistakes** are underlined in red while you write. The engine looks the open file through without running it ([Mistakes found before the program runs](#check)): rest the pointer on an underline to read what is wrong, with a hint and a link to the error, or go from one to the next with **F8** and **Shift + F8**. The **Problems** tab beside the output lists them all, with their number on the tab; press one to go to its place. A syntax error is shown alone, and the other mistakes once it is corrected.
- **Ctrl + Space** lists the keywords and functions you can put in at the cursor. The same list is in the right-click menu, as **Insert keyword or function…**.
- **View AST** shows the tokens and the syntax tree without running the code. It is the same information as `cuffc --ast`.
- **Line numbers** can be pressed to select a whole line, and dragged to select several lines at once.
- **View bytecode** runs the program and prints, in order with its output, the bytecode that each piece of it is compiled into. It is the same information as `cuffc --bytecode`.
- **Input (stdin)** is the text that `input()` reads. Whatever you write in the stdin tab is read one line at a time from the top, and `input()` returns an empty string once the lines run out. (In environments that support live input, a field appears in the output panel instead.)
- **File tabs** hold the files of your project. The `+` button adds a file, so you can build a program from several files that load each other with `use ... from ...` (see [Modules and libraries](#modules)). A run always starts from the active tab.
- **Share link** copies a URL that contains the whole project. Nothing is stored on a server, so you can pass code around with just a link.
- **Download** saves the current tab as a `.cuff` file.
- **Right-click** opens the IDE's own menu. In the editor it has cut, copy and paste, undo and redo, **Toggle comment** (`note:` at the start of the lines), **Find and replace**, Run, Format and View AST, and **Look up** for a function or library name under the pointer, which opens its entry in the [reference](/reference/). On a file tab it downloads or deletes the file, and in the output panel it copies or clears the output. Hold Shift for the browser's own menu.
- **Load an example** opens one of the ready-made programs. They are ordered from the basics upward.
- Your work is saved automatically in the browser's localStorage, so it survives a refresh.

::: warn Beware of infinite loops
CuffScript code runs in a separate worker inside the browser. If a run takes too long (8 seconds by default) it is stopped automatically, and you can always stop it yourself with the **Stop** button.
:::

## Running programs on your own computer {#running-locally}

To run CuffScript files outside the browser, you need the command-line tool `cuffc`. On Windows 10 or 11, the [installer](/download/) installs it with the `cuffsh` shell, a desktop IDE and the examples, and puts it on your `PATH`. On any platform you can build it from the engine source (a C++17 compiler is all you need) and give it a file:

```bash
make
./cuffc hello.cuff
```

`cuffc --check file.cuff` looks a program through for mistakes without running it ([Mistakes found before the program runs](#check)), `cuffc --ast file.cuff` prints the tokens and the syntax tree instead of running the program, and `cuffc --bytecode file.cuff` runs it and prints the bytecode that each piece of the program is compiled into. `--max-steps` and `--timeout` set an execution budget that stops a runaway program, `--root` sets the folder that modules and files must stay inside, `--allow-read` and `--allow-write` let `DLC:filesystem` reach a folder or a file outside it, `--no-network` and `--no-filesystem` switch those two libraries off, `--allow-private-network` lets `DLC:network` reach this machine and the local network, and `--hardware` gives a program the parts of your device that `DLC:hardware` can reach. Every argument after the file belongs to the script, which reads them with [`args()`](#args-exit), so `cuffc`'s own options come before the file. A program that ends with an error exits with status 1, and one that calls `exit(status)` with that status. To run CuffScript from a JavaScript or TypeScript project, install the `cuffscript-wasm` package. To write it in Visual Studio Code, with colours and formatting, install the [CuffScript extension](/download/#vscode).
