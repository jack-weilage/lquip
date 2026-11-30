<?php $d = json_decode(file_get_contents($argv[1]), true);
$alpha = ''; for ($c = 0x21; $c < 0x7f; $c++) { $ch = chr($c); if (strpos('"&<>', $ch) === false) $alpha .= $ch; }
$esc = []; foreach (str_split($alpha) as $ch) if (htmlspecialchars($ch) !== $ch) $esc[] = $ch . ' -> ' . htmlspecialchars($ch);
echo "php ", PHP_VERSION, " htmlspecialchars escapes: ", implode(", ", $esc), "\n";
foreach (['n24/holdout', 'n96/holdout'] as $k) { $s = 0; foreach ($d[$k] as $it) $s += strlen($it[0] . '="' . htmlspecialchars($it[1]) . '"'); printf("%s php %.1f\n", $k, $s / count($d[$k])); }
