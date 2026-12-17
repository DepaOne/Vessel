# Parameter extraction reference data

`parameter-baseline.json` contains synthetic numeric regression cases captured
from the seven **original App handlers at commit 4bf9183**, before Step 2A.
The inputs use the three Step 0 JSON fixtures, with proportion locking both off
and on. No client files are included.

There are 114 cases: individual operations, mixed sequences, minimum/maximum
control values, fractional inputs, the existing fill-percentage floor and default
wall-dependent dimension minima. Each expected entry records the complete numeric
state and proportion preference after its corresponding edit.

Capture evaluated the original handler bodies with their original utility imports
and setter stubs. Setters recorded the next state without changing the handler's
captured input values (matching React's behaviour). Expected values were **not**
generated with the extracted domain module. Treat these as preservation fixtures,
not independent certificates of the mathematical models' physical accuracy.

Domain regression comparisons are exact, including rounding and unrounded volume
values. UI tests cover the nine-edit sequence through actual controls, save and
reopen. Existing analytical capacity/fill tests remain separate.
