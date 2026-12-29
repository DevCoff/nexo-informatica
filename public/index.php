<?php
header('Cache-Control: no-store, no-cache, must-revalidate');
// A vitrine também pode rodar sem banco, com o catálogo de exemplo.
$html = file_get_contents(__DIR__ . '/index.html');
if (getenv('DB_HOST')) {
    $html = str_replace('<body>', '<body data-catalogo="catalogo.php">', $html);
}
echo $html;
