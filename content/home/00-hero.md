---
type: hero
title: CuffScript
slogan: “As easy as a game, as light as a feather, and as fast as a flash.”
---

CuffScript is a lightweight, general-purpose scripting language whose code reads close to natural language. Variables carry their types, blocks open with `do:` and close with `end`, and text patterns are written in words.

It has functions, classes, modules, pattern matching and error recovery, and it checks a whole program for mistakes before running it. The same small engine works as a command-line tool, inside a C++ or JavaScript application, and in a browser.

<div class="home-cta">
<a class="btn btn-primary" href="/guide/">Read the language guide</a>
<a class="btn" href="/ide/">
<span id="icon-play" class="home-btn-icon"></span>
Try it in the browser
</a>
</div>

::: div home-hero-try
```cuff
use DLC:list

list scores = [72, 95, 88]
loop each number score in scores do:
    if score >= 90 do:
        print(f"{score}: excellent")
    else do:
        print(f"{score}: keep going")
    end
end
print("average:", list_average(scores))
```

```output
72: keep going
95: excellent
88: keep going
average: 85
```
:::
