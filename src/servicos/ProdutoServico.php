<?php
declare(strict_types=1);

require_once __DIR__ . '/../repositorios/ProdutoRepositorio.php';

final class ProdutoServico
{
    public function __construct(private ProdutoRepositorio $repositorio)
    {
    }

    public function listarCatalogo(): array
    {
        return $this->repositorio->listarAtivos();
    }
}
