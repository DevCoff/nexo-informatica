# Manutenção preventiva e atualizações automatizadas — Nexo Informática

Este documento descreve como as dependências do projeto são versionadas, monitoradas e validadas automaticamente sem comprometer a estabilidade da branch `main` nem o ambiente de produção.

## Dependências monitoradas

O projeto mantém uma arquitetura enxuta em PHP, JavaScript puro e Docker, sem Composer e sem transformar o frontend em projeto npm:

| Ecossistema | Arquivo | Política de versão |
| --- | --- | --- |
| Docker (aplicação) | `Dockerfile` | Versão específica da série PHP 8.3 Apache (`php:8.3.x-apache-bookworm`). |
| Docker Compose (banco local) | `compose.yaml` | Série LTS `mysql:8.4`. |
| Pip (testes de interface) | `requirements.txt` | Versão fixa `playwright==X.Y.Z`, reutilizada também pelo Playwright Node no CI para manter Python e Node sincronizados no mesmo binário Chromium. |
| GitHub Actions | `.github/workflows/*.yml` | Actions oficiais compatíveis com Node.js 24 (`@v7`, `@v9`). |

## Como o Dependabot funciona

O arquivo `.github/dependabot.yml` está configurado para verificar atualizações toda **segunda-feira às 06:00 (`America/Sao_Paulo`)**, com:

- **Cooldown de 7 dias** para atualizações de versão (evita adotar pacotes recém-publicados antes de maturação; alertas de segurança continuam prioritários).
- **Limite de 3 Pull Requests abertos** por ecossistema (`docker`, `docker-compose`, `pip` e `github-actions`).
- **Conventional Commits** com prefixo `chore(deps)` e label `maintenance` (o GitHub adiciona `security` automaticamente em atualizações de segurança).
- **Bloqueio de saltos incompatíveis** (major de Actions/Pip e minor/major fora de `php:8.3` e `mysql:8.4`) sem decisão humana explícita.
- **Sem merge automático:** toda atualização depende de aprovação do CI e revisão do proprietário.

## Como revisar uma atualização

1. Abra o Pull Request gerado pelo Dependabot e confira qual dependência e faixa de versão estão sendo propostas.
2. Verifique o resultado completo do workflow **CI** (`.github/workflows/ci.yml`), que executa:
   - Compatibilidade das versões fixadas (`Dockerfile`, `compose.yaml` e `requirements.txt`).
   - Sintaxe PHP (`php -l`), versão portátil (`node montar.mjs`), lógica (`node testes/logica.mjs`) e regras do monitor (`node testes/monitor.mjs`).
   - Docker Compose com MySQL 8.4 em volume vazio, importação dos 50 produtos/4 categorias e endpoints HTTP.
   - Testes de banco (`testes/banco.php`), concorrência (`testes/concorrencia.php`), backup/restauração isolada e persistência após reinício dos contêineres.
   - Responsividade nas 6 resoluções (`python testes/loja.py`) e fluxos E2E (`node testes/e2e.mjs` em mobile `390×844` e desktop `1366×768`).
3. Só realize merge quando todos os checks estiverem verdes e o diff estiver coerente.

## Como interpretar falhas do CI e o monitoramento automático

O CI aplica **até 2 retentativas automáticas** exclusivamente para operações sujeitas a falhas transitórias de rede, download de pacotes/browsers ou inicialização de contêineres. Falhas de sintaxe, lógica, segurança, banco, integridade ou interface nunca são mascaradas nem repetidas indiscriminadamente.

Quando um PR do Dependabot falha no CI, o workflow separado `.github/workflows/monitor-dependabot.yml` (acionado por `workflow_run` sem fazer checkout nem executar código do PR):

- Mantém a branch `main` e a produção intactas na última versão funcional.
- Abre uma Issue objetiva com label `maintenance` e `bug` informando dependência, versão proposta, etapa que falhou, link do PR e execução do GitHub Actions (sem expor logs sensíveis).
- Atualiza a mesma Issue em novas falhas do PR, evitando duplicações.
- Registra comentário de recuperação e encerra a Issue automaticamente se uma execução posterior do CI passar.

## Como simular uma falha com segurança

- **Validação local da lógica do monitor (sem tocar no GitHub):**
  ```sh
  node testes/monitor.mjs
  ```
- **Simulação controlada no GitHub Actions (após o workflow estar na `main`):**
  1. Acesse **Actions → Monitoramento Dependabot → Run workflow**.
  2. Selecione `simulacao_resultado = failure`, informe uma dependência/versão fictícia e execute.
  3. Confira a criação da Issue `[Simulação]`, repita com `failure` para validar a prevenção de duplicidade e execute com `success` para confirmar o registro de recuperação e o encerramento automático.

## Execução dos testes localmente

```sh
# Sintaxe PHP e build portátil / lógica Node
node montar.mjs
node testes/logica.mjs
node testes/monitor.mjs

# Testes de interface nas 6 resoluções (requer Python 3.12+ e Playwright)
python -m pip install -r requirements.txt
python -m playwright install chromium
python testes/loja.py

# Ambiente completo com Docker Compose + MySQL 8.4 (veja docs/migracao.md)
docker compose up --build -d
```

## Como recuperar uma versão anterior

- Se uma atualização já integrada causar problema inesperado:
  1. Reverta o commit de merge na `main` com `git revert -m 1 <sha_do_merge>` e envie via `git push origin main` (sem push forçado).
  2. O Render publicará automaticamente a versão restaurada e o CI validará a `main`.
  3. Caso uma alteração de banco esteja envolvida, siga o procedimento de restauração em [docs/backup.md](backup.md).

## Configurações recomendadas no GitHub (ativação manual pelo proprietário)

Durante a revisão do repositório, constatou-se que a proteção da `main` e os alertas do Dependabot ainda não estão ativos. Recomendações que preservam a autonomia do proprietário:

1. **Settings → Advanced Security / Code security:** ativar **Dependabot alerts** e **Dependabot security updates** (gratuitos em repositórios públicos).
2. **Settings → Rules → Rulesets (ou Branches):** criar regra leve para `main` exigindo o status check `PHP, Node, Python, Docker MySQL 8.4 e E2E` antes do merge em PRs, mantendo **bypass para o administrador/proprietário** e bloqueando push forçado (`Block force pushes`).
3. **Settings → Actions → General:** manter **Read repository contents and packages permissions** como padrão de workflow e **Allow auto-merge** desativado.

## Limitações da automação

- O evento `workflow_run` e o disparo manual `workflow_dispatch` só entram em operação no GitHub após o arquivo `.github/workflows/monitor-dependabot.yml` estar presente na branch padrão (`main`).
- O Dependabot não executa testes por conta própria; a segurança depende do workflow `CI` permanecer ativo e íntegro.
- Atualizações que alteram contratos de versão principal (ex.: PHP 8.4 ou MySQL 9) exigem revisão humana planejada fora da automação semanal.
- A automação não corrige código nem realiza diagnósticos por inteligência artificial (escopo reservado apenas para planejamento futuro na Milestone 09).
