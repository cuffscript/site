---
group: Control flow
summary: Conditionals, loops, printing and input, working with lists and maps
---

## Conditionals {#conditionals}

An `if` statement runs its body only when its condition is true. You can add any number of `else if` branches and one final `else`; the first branch whose condition is true runs, and the others are skipped. A condition can be any value, and it is judged by the rules in [Truthiness](#truthiness): `false`, `0`, `empty`, an empty text, an empty list and an empty map count as false, and everything else as true. A variable that you create inside a branch belongs to the surrounding scope, because `if` does not open a scope of its own.

```cuff
number score = 85

if score >= 90 do:
    print("Excellent")
else if score >= 80 do:
    print("Good")
else do:
    print("Keep trying")
end
```

```output
Good
```

## Loops {#loops}

CuffScript has three loops. Each one repeats its body, and each ends with `end`.

**`loop repeat`** counts through a range of whole numbers: `loop repeat number i = 1 ~ 10 do:` declares the loop variable `i` (its type must accept numbers, so `number` or `any`) and runs the body once for each whole number from `1` to `10`, with `i` holding the current number. Both ends are included, they are worked out once before the first pass, and they must be whole numbers. If the start is larger than the end, the loop counts down. Such a range is never empty: `1 ~ 1` runs once, and `1 ~ 0` runs **twice**, with `i` equal to `1` and then `0`, because it counts down.

```cuff
loop repeat number i = 1 ~ 3 do:
    print(i * i)
end

loop repeat number k = 3 ~ 1 do:
    print(k)
end

loop repeat number j = 1 ~ 0 do:
    print(j)
end
```

```output
1
4
9
3
2
1
1
0
```

**`by`** after the range gives it a step, and says which way to count: up when the step is positive, down when it is negative. `1 ~ 10 by 3` is 1, 4, 7 and 10, and `10 ~ 1 by -4` is 10, 6 and 2; the steps may pass over the end. The step is a whole number other than `0`. A range with a step **can** be empty, and the body then does not run, so `1 ~ length(items) by 1` is the way to count the positions of a list that may have none:

```cuff
loop repeat number minute = 0 ~ 60 by 15 do:
    print(minute)
end

list items = []
loop repeat number i = 1 ~ length(items) by 1 do:
    print("never printed", items[i])
end
```

```output
0
15
30
45
60
```

**`loop while`** tests its condition before every pass and stops as soon as it is false. Make sure something in the body eventually changes the condition, or the loop never ends.

```cuff
number n = 1
loop while n < 20 do:
    n *= 3
end
print(n)
```

```output
27
```

**`loop each`** visits what a collection holds: the elements of a list, the keys of a map (in the order they were added), or the characters of a text. The loop variable is declared in the header together with its type, as in `loop each str word in words do:`, and every element is checked against that type as it is taken (`DeclarationTypeMismatch`); use `any` when the elements differ. An empty collection runs the body no times. The loop visits what the collection held when it started, so adding to the list inside the body does not make the loop longer. This is the loop to use whenever you want to go through a list, because a `repeat` loop over its positions would run twice for an empty list.

```cuff
loop each str word in ["red", "", "blue", "stop", "green"] do:
    if word is "" do:
        skip
    end
    if word is "stop" do:
        stop
    end
    print(word)
end

loop each str key in {"a": 1, "b": 2} do:
    print(key)
end

loop each str ch in "hey" do:
    print(ch)
end
```

```output
red
blue
a
b
h
e
y
```

Two statements steer a loop from inside its body. **`stop`** ends the nearest enclosing loop immediately. **`skip`** ends the current pass of the nearest enclosing loop and goes on with the next one. Either one outside a loop is an error (`StopOutsideLoop` ({{error.StopOutsideLoop}})).

**A loop does not open a scope.** The loop variable, and anything you declare in the body, are still there after the loop, holding their last values.

```cuff
loop repeat number i = 1 ~ 3 do:
    number squared = i * i
end
print(i, squared)
```

```output
3 9
```

**Names in brackets** in a `loop each` take every element apart, as they do in [a declaration](#unpacking). Each element must be a list with one item for each name. Over a map, two names give the key and its value, as they were when the loop began:

```cuff
loop each [str name, number score] in [["Ann", 90], ["Bob", 72]] do:
    print(name, score)
end

map stock = {"tea": 3, "milk": 0}
loop each [str item, number count] in stock do:
    print(item, count)
end
```

```output
Ann 90
Bob 72
tea 3
milk 0
```

## Printing and reading input {#print-input}

`print(a, b, ...)` writes its arguments separated by single spaces and ends the line. A text is written as it is, and any other value in its display form ([Text and f-strings](#text)). `print()` with no arguments writes an empty line, and an empty text argument still takes its place between the spaces.

`input()` reads one line from the standard input and gives it back as a `str`, without its line ending. `input("Name? ")` writes the prompt first. A byte order mark at the start of the first line it reads (as Notepad can save one) is dropped. When the input is used up it returns the empty string, so a loop that reads until it sees a blank line also stops at the end of the input. In the IDE, the input comes from the stdin tab.

```cuff skip
str answer = input("Name? ")
print("Hello,", answer)
```

## Arguments, exit and assert {#args-exit}

Four built-ins, available without `use`, turn a script into a command-line program:

- `args()` is the list of arguments the program was given, as `str`s: `cuffc tool.cuff a b` gives `["a", "b"]`. Each call gives a new list. In this IDE, and anywhere else nothing passes arguments, it is an empty list.
- `exit(status)` ends the program at once, with a status from 0 to 255 that the shell or another program can test. It is not an error: there is no report, no `or_else` stops it, and tasks that are still waiting do not finish. A status outside 0 to 255, or one that is not a whole number, is {{error.InvalidArgumentValue}}.
- `assert(condition, message)` raises {{error.AssertionFailed}} when the condition is false. `or_else` catches it like any other error. The message must be a `str`.
- `print_error(...)` writes what `print` would, to standard error instead of standard output. In the IDE it shows in the console like an error line.

A program that declares a function with one of these names keeps its own.

```cuff
list given = args()
print(length(given), "arguments")
assert(length(given) < 100, "too many arguments")
print_error("this line goes to standard error")
exit(0)
print("never printed")
```

```output
0 arguments
```

## Working with lists and maps {#collections}

Collections are changed with three statements instead of methods: an assignment, `add` and `remove`. Each of them takes a **place**: a spot that holds a value. A place is a variable name, followed by any number of steps: `[index]` to go into a list or a map, and `.field` to go into an object. For example `inventory`, `grid[2]`, `grid[2][3]`, `player.score` and `team[1].tags[2]` are all places. A slice such as `x[1~2]` and the result of a call such as `f()` are not places.

| Statement | What it does |
|---|---|
| `[place] = [value]` | Replaces what the place holds. For a list item that is the element at that position, for a map it sets or creates the key, and for a field it sets the field. A variable and a field keep their declared type. |
| `[place] += [value]` | Replaces what the place holds with `[place] + ([value])`. `-=`, `*=` and `/=` do the same with their operators. What they change must exist, so a map needs the key already. |
| `add [value] to [place]` | Appends the value to the end of the list that the place holds. |
| `remove at [position] from [place]` | Removes the element at that position of the list. |
| `remove [value] from [place]` | Removes the first element equal to the value, whatever its type (`ElementNotFound` ({{error.ElementNotFound}}) when there is none). From a map it deletes the key, and a key that is missing is ignored. |

Every step of a place before the last one is only *read*, so these statements change the collection that the place leads to, in place, and every name that refers to it sees the change.

```cuff
list inventory = ["sword", "shield"]
add "potion" to inventory
inventory[1] = "magic staff"
print(inventory)
remove at 2 from inventory
print(inventory)
remove "potion" from inventory
print(inventory)

map profile = {"name": "Bob"}
profile["level"] = 50
print(profile)
remove "level" from profile
print(profile)
```

```output
["magic staff", "shield", "potion"]
["magic staff", "potion"]
["magic staff"]
{"name": "Bob", "level": 50}
{"name": "Bob"}
```

**`+=` on a list makes a new list.** `xs += [4]` is `xs = xs + [4]`, so another name that refers to the old list keeps it. `add 4 to xs` changes the list itself, for every name:

```cuff
list first = [1]
list second = first
first += [2]
add 3 to second
print(first, second)
```

```output
[1, 2] [1, 3]
```

**Position or value.** `remove at [position]` takes a position, and `remove [value]` takes a value of any type, so removing the number `20` from `[10, 20, 30]` and removing the second element are two different statements.

```cuff
list items = [10, 20, 30, 20]
remove 20 from items
remove at 1 from items
print(items)
```

```output
[30, 20]
```

**Positions must exist.** Position `0` raises `ZeroIndexAccess` ({{error.ZeroIndexAccess}}) and a position past the end raises `IndexOutOfRange` ({{error.IndexOutOfRange}}), for an assignment to an element and for `remove at` alike. `add`, and `remove at`, need a list; using them on a map is an error.

**A list as a queue.** `add` at the end and `remove at 1` at the front work well together: neither moves the other items, so it is fast however long the list is. Removing from the middle of a long list does move items.

**Nested collections.** Because a place can have any number of steps, the same three statements reach as deep as you like.

```cuff
list grid = [[1, 2], [3, 4]]
add 5 to grid[1]          note: adds to the inner list
grid[2][1] = 30   note: changes an item two levels down
print(grid)
```

```output
[[1, 2, 5], [30, 4]]
```

**Sharing and copying.** Lists, maps and objects are shared when you assign them, so a change made through one name shows through the other. `copy(x)` (also written `x.copy()`) makes a separate copy. The copy is shallow: a list or object stored inside it is still shared with the original. What belongs to a [constant](#constants) is the exception: it is copied as well, so that everything in the copy can be changed.

```cuff
list a = [1, 2, 3]
list b = a
add 4 to b
list c = copy(a)
add 5 to c
print(a, c)
```

```output
[1, 2, 3, 4] [1, 2, 3, 4, 5]
```

**Looking inside a collection.** The functions `length`, `contains` and `index_of` are built in, so they need no library. `length(x)` is the number of characters of a text, elements of a list or keys of a map. `contains(x, v)` asks whether a text has the part `v`, a list has an element equal to `v`, or a map has the key `v`. `index_of(x, v)` gives the 1-based position of the first match in a text or a list, or `empty`.

```cuff
list items = [10, 20, 30]
print(length(items), contains(items, 20), index_of(items, 30))
```

```output
3 true 3
```
