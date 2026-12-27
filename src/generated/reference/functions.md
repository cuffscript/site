# Function index

Every function a script can call, with the page that describes it. Functions marked "always available" need no
`use`; the others come with the library named in the second column. The last column is the name the function has when it is written as a method of its first argument
(`"abc".upper()` for `str_upper("abc")`; see [method calls](/reference/language/#104-method-calls-on-built-in-values)), and is empty for a function that has no such form.

| Function | Library | Method |
| :--- | :--- | :--- |
| [`args`](/reference/builtins/#args) | always available |  |
| [`assert`](/reference/builtins/#assert) | always available |  |
| [`contains`](/reference/builtins/#contains) | always available | `contains` |
| [`copy`](/reference/builtins/#copy) | always available | `copy` |
| [`count`](/reference/builtins/) | always available | `count` |
| [`csv_parse`](/reference/dlc/csv/#csv_parse) | `DLC:csv` |  |
| [`csv_parse_records`](/reference/dlc/csv/#csv_parse_records) | `DLC:csv` |  |
| [`csv_write`](/reference/dlc/csv/#csv_write) | `DLC:csv` |  |
| [`csv_write_records`](/reference/dlc/csv/#csv_write_records) | `DLC:csv` |  |
| [`datetime_format`](/reference/dlc/datetime/#datetime_format) | `DLC:datetime` |  |
| [`datetime_make`](/reference/dlc/datetime/#datetime_make) | `DLC:datetime` |  |
| [`datetime_offset`](/reference/dlc/datetime/#datetime_offset) | `DLC:datetime` |  |
| [`datetime_parse`](/reference/dlc/datetime/#datetime_parse) | `DLC:datetime` |  |
| [`datetime_parts`](/reference/dlc/datetime/#datetime_parts) | `DLC:datetime` |  |
| [`exit`](/reference/builtins/#exit) | always available |  |
| [`file_add`](/reference/dlc/filesystem/#file_add) | `DLC:filesystem` |  |
| [`file_copy`](/reference/dlc/filesystem/#file_copy) | `DLC:filesystem` |  |
| [`file_exist`](/reference/dlc/filesystem/#file_exist) | `DLC:filesystem` |  |
| [`file_isdir`](/reference/dlc/filesystem/#file_isdir) | `DLC:filesystem` |  |
| [`file_list`](/reference/dlc/filesystem/#file_list) | `DLC:filesystem` |  |
| [`file_makedir`](/reference/dlc/filesystem/#file_makedir) | `DLC:filesystem` |  |
| [`file_move`](/reference/dlc/filesystem/#file_move) | `DLC:filesystem` |  |
| [`file_read`](/reference/dlc/filesystem/#file_read) | `DLC:filesystem` |  |
| [`file_readlines`](/reference/dlc/filesystem/#file_readlines) | `DLC:filesystem` |  |
| [`file_remove`](/reference/dlc/filesystem/#file_remove) | `DLC:filesystem` |  |
| [`file_removedir`](/reference/dlc/filesystem/#file_removedir) | `DLC:filesystem` |  |
| [`file_size`](/reference/dlc/filesystem/#file_size) | `DLC:filesystem` |  |
| [`file_write`](/reference/dlc/filesystem/#file_write) | `DLC:filesystem` |  |
| [`find`](/reference/builtins/) | always available | `find` |
| [`find_all`](/reference/builtins/) | always available | `find_all` |
| [`from_json`](/reference/dlc/json/#from_json) | `DLC:json` | `from_json` |
| [`hash_base64_decode`](/reference/dlc/hash/#hash_base64_decode) | `DLC:hash` |  |
| [`hash_base64_encode`](/reference/dlc/hash/#hash_base64_encode) | `DLC:hash` |  |
| [`hash_base64url_decode`](/reference/dlc/hash/#hash_base64url_decode) | `DLC:hash` |  |
| [`hash_base64url_encode`](/reference/dlc/hash/#hash_base64url_encode) | `DLC:hash` |  |
| [`hash_crc32`](/reference/dlc/hash/#hash_crc32) | `DLC:hash` |  |
| [`hash_equal`](/reference/dlc/hash/#hash_equal) | `DLC:hash` |  |
| [`hash_from_bytes`](/reference/dlc/hash/#hash_from_bytes) | `DLC:hash` |  |
| [`hash_hex_decode`](/reference/dlc/hash/#hash_hex_decode) | `DLC:hash` |  |
| [`hash_hex_encode`](/reference/dlc/hash/#hash_hex_encode) | `DLC:hash` |  |
| [`hash_hmac_sha256`](/reference/dlc/hash/#hash_hmac_sha256) | `DLC:hash` |  |
| [`hash_hmac_sha512`](/reference/dlc/hash/#hash_hmac_sha512) | `DLC:hash` |  |
| [`hash_md5`](/reference/dlc/hash/#hash_md5) | `DLC:hash` |  |
| [`hash_pbkdf2_sha256`](/reference/dlc/hash/#hash_pbkdf2_sha256) | `DLC:hash` |  |
| [`hash_sha1`](/reference/dlc/hash/#hash_sha1) | `DLC:hash` |  |
| [`hash_sha256`](/reference/dlc/hash/#hash_sha256) | `DLC:hash` |  |
| [`hash_sha512`](/reference/dlc/hash/#hash_sha512) | `DLC:hash` |  |
| [`hash_to_bytes`](/reference/dlc/hash/#hash_to_bytes) | `DLC:hash` |  |
| [`hash_url_decode`](/reference/dlc/hash/#hash_url_decode) | `DLC:hash` |  |
| [`hash_url_encode`](/reference/dlc/hash/#hash_url_encode) | `DLC:hash` |  |
| [`hw_analog`](/reference/dlc/hardware/#hw_analog) | `DLC:hardware` |  |
| [`hw_battery`](/reference/dlc/hardware/#hw_battery) | `DLC:hardware` |  |
| [`hw_beep`](/reference/dlc/hardware/#hw_beep) | `DLC:hardware` |  |
| [`hw_button`](/reference/dlc/hardware/#hw_button) | `DLC:hardware` |  |
| [`hw_led`](/reference/dlc/hardware/#hw_led) | `DLC:hardware` |  |
| [`hw_pin`](/reference/dlc/hardware/#hw_pin) | `DLC:hardware` |  |
| [`hw_pwm`](/reference/dlc/hardware/#hw_pwm) | `DLC:hardware` |  |
| [`hw_screen_text`](/reference/dlc/hardware/#hw_screen_text) | `DLC:hardware` |  |
| [`hw_sensor`](/reference/dlc/hardware/#hw_sensor) | `DLC:hardware` |  |
| [`hw_serial`](/reference/dlc/hardware/#hw_serial) | `DLC:hardware` |  |
| [`hw_supports`](/reference/dlc/hardware/#hw_supports) | `DLC:hardware` |  |
| [`index_of`](/reference/builtins/#index_of) | always available | `index_of` |
| [`input`](/reference/builtins/#input) | always available |  |
| [`length`](/reference/builtins/#length) | always available | `length` |
| [`list_average`](/reference/dlc/list/#list_average) | `DLC:list` | `average` |
| [`list_flatten`](/reference/dlc/list/#list_flatten) | `DLC:list` | `flatten` |
| [`list_join`](/reference/dlc/list/#list_join) | `DLC:list` | `join` |
| [`list_range`](/reference/dlc/list/#list_range) | `DLC:list` |  |
| [`list_reverse`](/reference/dlc/list/#list_reverse) | `DLC:list` | `reverse` |
| [`list_sort`](/reference/dlc/list/#list_sort) | `DLC:list` | `sort` |
| [`list_sort_by`](/reference/dlc/list/#list_sort_by) | `DLC:list` | `sort_by` |
| [`list_sum`](/reference/dlc/list/#list_sum) | `DLC:list` | `sum` |
| [`list_unique`](/reference/dlc/list/#list_unique) | `DLC:list` | `unique` |
| [`map_entries`](/reference/dlc/map/#map_entries) | `DLC:map` | `entries` |
| [`map_has_key`](/reference/dlc/map/#map_has_key) | `DLC:map` | `has_key` |
| [`map_keys`](/reference/dlc/map/#map_keys) | `DLC:map` | `keys` |
| [`map_merge`](/reference/dlc/map/#map_merge) | `DLC:map` | `merge` |
| [`map_values`](/reference/dlc/map/#map_values) | `DLC:map` | `values` |
| [`match`](/reference/builtins/) | always available | `match` |
| [`math_abs`](/reference/dlc/math/#math_abs) | `DLC:math` | `abs` |
| [`math_acos`](/reference/dlc/math/#math_acos) | `DLC:math` | `acos` |
| [`math_asin`](/reference/dlc/math/#math_asin) | `DLC:math` | `asin` |
| [`math_atan`](/reference/dlc/math/#math_atan) | `DLC:math` | `atan` |
| [`math_atan2`](/reference/dlc/math/#math_atan2) | `DLC:math` | `atan2` |
| [`math_bit_and`](/reference/dlc/math/#math_bit_and) | `DLC:math` | `bit_and` |
| [`math_bit_not`](/reference/dlc/math/#math_bit_not) | `DLC:math` | `bit_not` |
| [`math_bit_or`](/reference/dlc/math/#math_bit_or) | `DLC:math` | `bit_or` |
| [`math_bit_shl`](/reference/dlc/math/#math_bit_shl) | `DLC:math` | `bit_shl` |
| [`math_bit_shr`](/reference/dlc/math/#math_bit_shr) | `DLC:math` | `bit_shr` |
| [`math_bit_test`](/reference/dlc/math/#math_bit_test) | `DLC:math` | `bit_test` |
| [`math_bit_xor`](/reference/dlc/math/#math_bit_xor) | `DLC:math` | `bit_xor` |
| [`math_ceil`](/reference/dlc/math/#math_ceil) | `DLC:math` | `ceil` |
| [`math_clamp`](/reference/dlc/math/#math_clamp) | `DLC:math` | `clamp` |
| [`math_cos`](/reference/dlc/math/#math_cos) | `DLC:math` | `cos` |
| [`math_e`](/reference/dlc/math/#math_e) | `DLC:math` |  |
| [`math_exp`](/reference/dlc/math/#math_exp) | `DLC:math` | `exp` |
| [`math_floor`](/reference/dlc/math/#math_floor) | `DLC:math` | `floor` |
| [`math_from_base`](/reference/dlc/math/#math_from_base) | `DLC:math` | `from_base` |
| [`math_log`](/reference/dlc/math/#math_log) | `DLC:math` | `log` |
| [`math_log10`](/reference/dlc/math/#math_log10) | `DLC:math` | `log10` |
| [`math_log2`](/reference/dlc/math/#math_log2) | `DLC:math` | `log2` |
| [`math_max`](/reference/dlc/math/#math_max) | `DLC:math` |  |
| [`math_min`](/reference/dlc/math/#math_min) | `DLC:math` |  |
| [`math_mod`](/reference/dlc/math/#math_mod) | `DLC:math` | `mod` |
| [`math_pi`](/reference/dlc/math/#math_pi) | `DLC:math` |  |
| [`math_pow`](/reference/dlc/math/#math_pow) | `DLC:math` | `pow` |
| [`math_round`](/reference/dlc/math/#math_round) | `DLC:math` | `round` |
| [`math_sign`](/reference/dlc/math/#math_sign) | `DLC:math` | `sign` |
| [`math_sin`](/reference/dlc/math/#math_sin) | `DLC:math` | `sin` |
| [`math_sqrt`](/reference/dlc/math/#math_sqrt) | `DLC:math` | `sqrt` |
| [`math_tan`](/reference/dlc/math/#math_tan) | `DLC:math` | `tan` |
| [`math_to_base`](/reference/dlc/math/#math_to_base) | `DLC:math` | `to_base` |
| [`math_to_fixed`](/reference/dlc/math/#math_to_fixed) | `DLC:math` | `to_fixed` |
| [`math_trunc`](/reference/dlc/math/#math_trunc) | `DLC:math` | `trunc` |
| [`network_get`](/reference/dlc/network/#network_get) | `DLC:network` |  |
| [`network_post`](/reference/dlc/network/#network_post) | `DLC:network` |  |
| [`network_request`](/reference/dlc/network/#network_request) | `DLC:network` |  |
| [`pack_decode`](/reference/dlc/pack/#pack_decode) | `DLC:pack` |  |
| [`pack_encode`](/reference/dlc/pack/#pack_encode) | `DLC:pack` |  |
| [`pack_length`](/reference/dlc/pack/#pack_length) | `DLC:pack` |  |
| [`pack_size`](/reference/dlc/pack/#pack_size) | `DLC:pack` |  |
| [`path_basename`](/reference/dlc/path/#path_basename) | `DLC:path` |  |
| [`path_dirname`](/reference/dlc/path/#path_dirname) | `DLC:path` |  |
| [`path_extension`](/reference/dlc/path/#path_extension) | `DLC:path` |  |
| [`path_is_absolute`](/reference/dlc/path/#path_is_absolute) | `DLC:path` |  |
| [`path_join`](/reference/dlc/path/#path_join) | `DLC:path` |  |
| [`path_normalize`](/reference/dlc/path/#path_normalize) | `DLC:path` |  |
| [`path_relative`](/reference/dlc/path/#path_relative) | `DLC:path` |  |
| [`path_split`](/reference/dlc/path/#path_split) | `DLC:path` |  |
| [`path_stem`](/reference/dlc/path/#path_stem) | `DLC:path` |  |
| [`path_with_extension`](/reference/dlc/path/#path_with_extension) | `DLC:path` |  |
| [`pattern`](/reference/builtins/) | always available |  |
| [`print`](/reference/builtins/#print) | always available |  |
| [`print_error`](/reference/builtins/#print_error) | always available |  |
| [`random_choice`](/reference/dlc/random/#random_choice) | `DLC:random` |  |
| [`random_float`](/reference/dlc/random/#random_float) | `DLC:random` |  |
| [`random_int`](/reference/dlc/random/#random_int) | `DLC:random` |  |
| [`random_seed`](/reference/dlc/random/#random_seed) | `DLC:random` |  |
| [`random_shuffle`](/reference/dlc/random/#random_shuffle) | `DLC:random` |  |
| [`replace`](/reference/builtins/) | always available | `replace` |
| [`replace_all`](/reference/builtins/) | always available | `replace_all` |
| [`split`](/reference/builtins/) | always available | `split` |
| [`str_char_code`](/reference/dlc/string/#str_char_code) | `DLC:string` | `char_code` |
| [`str_ends_with`](/reference/dlc/string/#str_ends_with) | `DLC:string` | `ends_with` |
| [`str_from_char_code`](/reference/dlc/string/#str_from_char_code) | `DLC:string` | `from_char_code` |
| [`str_lower`](/reference/dlc/string/#str_lower) | `DLC:string` | `lower` |
| [`str_pad_left`](/reference/dlc/string/#str_pad_left) | `DLC:string` | `pad_left` |
| [`str_pad_right`](/reference/dlc/string/#str_pad_right) | `DLC:string` | `pad_right` |
| [`str_repeat`](/reference/dlc/string/#str_repeat) | `DLC:string` | `repeat` |
| [`str_starts_with`](/reference/dlc/string/#str_starts_with) | `DLC:string` | `starts_with` |
| [`str_trim`](/reference/dlc/string/#str_trim) | `DLC:string` | `trim` |
| [`str_trim_end`](/reference/dlc/string/#str_trim_end) | `DLC:string` | `trim_end` |
| [`str_trim_start`](/reference/dlc/string/#str_trim_start) | `DLC:string` | `trim_start` |
| [`str_upper`](/reference/dlc/string/#str_upper) | `DLC:string` | `upper` |
| [`task_done`](/reference/builtins/#task_done) | always available | `done` |
| [`time_now`](/reference/dlc/time/#time_now) | `DLC:time` |  |
| [`time_sleep`](/reference/dlc/time/#time_sleep) | `DLC:time` |  |
| [`time_timestamp`](/reference/dlc/time/#time_timestamp) | `DLC:time` |  |
| [`to_boolean`](/reference/dlc/convert/) | `DLC:convert` |  |
| [`to_boolean`](/reference/builtins/#to_boolean) | always available | `to_boolean` |
| [`to_json`](/reference/dlc/json/#to_json) | `DLC:json` | `to_json` |
| [`to_number`](/reference/dlc/convert/) | `DLC:convert` |  |
| [`to_number`](/reference/builtins/#to_number) | always available | `to_number` |
| [`to_str`](/reference/dlc/convert/) | `DLC:convert` |  |
| [`to_str`](/reference/builtins/#to_str) | always available | `to_str` |
| [`type_of`](/reference/builtins/#type_of) | always available | `type_of` |
