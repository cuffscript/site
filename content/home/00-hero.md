---
type: hero
title: CuffScript
slogan: “As easy as a game, as light as a feather, and as fast as a flash.”
---

CuffScript is a language built less to perfect any one piece of syntax than to make programming itself feel less intimidating. There is nothing to install or configure: press **Run** on the program here, or open the IDE and run your first line in your browser within a few seconds.

<div class="home-cta">
<a class="btn btn-primary" href="/ide/">
<span id="icon-play" class="home-btn-icon"></span>
Run it in the IDE
</a>
<a class="btn" href="/guide/">Read the language guide</a>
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
