<?php
declare(strict_types=1);

final class AdminConsultaHelper
{
    public static function minusculo(string $texto): string
    {
        return function_exists('mb_strtolower') ? mb_strtolower($texto, 'UTF-8') : strtolower($texto);
    }

    /**
     * Calcula paginação segura a partir do total de registros e filtros de entrada.
     *
     * @return array{pagina: int, por_pagina: int, total_paginas: int, offset: int}
     */
    public static function paginar(int $total, array $filtros, int $padraoPorPagina = 12): array
    {
        $porPagina = max(1, min(50, (int) ($filtros['por_pagina'] ?? $padraoPorPagina)));
        $pagina = max(1, (int) ($filtros['pagina'] ?? 1));
        $totalPaginas = max(1, (int) ceil($total / $porPagina));
        $pagina = min($pagina, $totalPaginas);

        return [
            'pagina' => $pagina,
            'por_pagina' => $porPagina,
            'total_paginas' => $totalPaginas,
            'offset' => ($pagina - 1) * $porPagina,
        ];
    }

    public static function respostaPaginada(array $itens, int $total, array $paginacao): array
    {
        return [
            'itens' => $itens,
            'total' => $total,
            'pagina' => $paginacao['pagina'],
            'total_paginas' => $paginacao['total_paginas'],
            'por_pagina' => $paginacao['por_pagina'],
        ];
    }
}
