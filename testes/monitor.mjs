// Valida a lógica inline de .github/workflows/monitor-dependabot.yml em simulação controlada:
// autor estrito, origem/destino, SHA atual, posse da Issue, sanitização, deduplicação e recuperação.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const yml = readFileSync('.github/workflows/monitor-dependabot.yml', 'utf8');
assert.ok(!yml.includes('actions/checkout'), 'Workflow privilegiado não deve fazer checkout de código do PR');
assert.ok(!yml.includes('pull_request_target'), 'Workflow não deve usar pull_request_target');
assert.ok(yml.includes('github.event.workflow_run.head_branch'), 'Concurrency deve agrupar execuções do mesmo PR');

const match = yml.match(/script:\s*\|\r?\n([\s\S]+)$/);
assert.ok(match, 'Bloco script não encontrado em monitor-dependabot.yml');
const linhas = match[1].split(/\r?\n/);
const indent = linhas.find(l => l.trim().length > 0).match(/^(\s*)/)[1].length;
const codigo = linhas.map(l => l.slice(indent)).join('\n');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const executarScript = new AsyncFunction('github', 'context', 'core', codigo);

function criarAmbienteFake() {
  const issues = [];
  const comments = [];
  const logs = [];
  const repoObj = { full_name: 'DevCoff/nexo-informatica' };
  const prs = new Map([
    [99, {
      number: 99,
      title: 'chore(deps): bump playwright from `1.66.1` to <1.67.0>\n[link]',
      html_url: 'https://github.com/DevCoff/nexo-informatica/pull/99',
      user: { login: 'dependabot[bot]' },
      head: { sha: 'sha-atual-99', repo: repoObj },
      base: { ref: 'main', repo: repoObj },
    }],
    [100, {
      number: 100,
      title: 'chore(deps): bump fake',
      html_url: 'https://github.com/DevCoff/nexo-informatica/pull/100',
      user: { login: 'usuario-externo' },
      head: { sha: 'sha-100', repo: repoObj },
      base: { ref: 'main', repo: repoObj },
    }],
    [101, {
      number: 101,
      title: 'chore(deps): bump playwright from 1.66.1 to 1.67.0',
      html_url: 'https://github.com/DevCoff/nexo-informatica/pull/101',
      user: { login: 'dependabot[bot]' },
      head: { sha: 'sha-101', repo: { full_name: 'atacante/nexo-informatica' } },
      base: { ref: 'main', repo: repoObj },
    }],
    [102, {
      number: 102,
      title: 'chore(deps): bump playwright from 1.66.1 to 1.67.0',
      html_url: 'https://github.com/DevCoff/nexo-informatica/pull/102',
      user: { login: 'dependabot[bot]' },
      head: { sha: 'sha-102', repo: repoObj },
      base: { ref: 'develop', repo: repoObj },
    }],
  ]);

  const github = {
    rest: {
      pulls: {
        get: async ({ pull_number }) => ({ data: prs.get(pull_number) }),
        list: async () => ({ data: [] }),
      },
      actions: {
        listJobsForWorkflowRun: async () => ({
          data: {
            jobs: [{
              name: 'PHP, Node, Python, Docker MySQL 8.4 e E2E',
              conclusion: 'failure',
              steps: [
                { name: 'Verificar sintaxe PHP', conclusion: 'success' },
                { name: 'Executar <script> `testes/loja.py`', conclusion: 'failure' },
              ],
            }],
          },
        }),
      },
      issues: {
        listForRepo: async ({ state }) => ({ data: issues.filter(i => i.state === state) }),
        create: async ({ title, body, labels }) => {
          const novo = { number: issues.length + 1, title, body, labels, state: 'open', user: { login: 'github-actions[bot]' } };
          issues.push(novo);
          return { data: novo };
        },
        createComment: async ({ issue_number, body }) => {
          comments.push({ issue_number, body });
          return { data: { id: comments.length } };
        },
        update: async ({ issue_number, state }) => {
          const alvo = issues.find(i => i.number === issue_number);
          alvo.state = state;
          return { data: alvo };
        },
      },
    },
  };

  const core = { info: msg => logs.push(msg) };
  return { github, core, issues, comments, logs };
}

const env = criarAmbienteFake();
const baseCtx = { repo: { owner: 'DevCoff', repo: 'nexo-informatica' }, serverUrl: 'https://github.com', runId: 5001 };

// 1. PR de outro autor mesmo usando prefixo dependabot/ deve ser ignorado
await executarScript(env.github, {
  ...baseCtx, eventName: 'workflow_run',
  payload: {
    workflow_run: {
      id: 5001, event: 'pull_request', conclusion: 'failure', head_branch: 'dependabot/pip/fake',
      head_sha: 'sha-100', actor: { login: 'usuario-externo' },
      html_url: 'https://github.com/DevCoff/nexo-informatica/actions/runs/5001',
      pull_requests: [{ number: 100 }],
    },
  },
}, env.core);
assert.equal(env.issues.length, 0, 'Prefixo dependabot/ sem autor dependabot[bot] deve ser ignorado');

// 2. PR de fork deve ser ignorado
await executarScript(env.github, {
  ...baseCtx, eventName: 'workflow_run',
  payload: {
    workflow_run: {
      id: 5002, event: 'pull_request', conclusion: 'failure', head_branch: 'dependabot/pip/playwright',
      head_sha: 'sha-101', actor: { login: 'dependabot[bot]' },
      html_url: 'https://github.com/DevCoff/nexo-informatica/actions/runs/5002',
      pull_requests: [{ number: 101 }],
    },
  },
}, env.core);
assert.equal(env.issues.length, 0, 'PR originado de fork deve ser ignorado');

// 3. PR cujo destino não é main deve ser ignorado
await executarScript(env.github, {
  ...baseCtx, eventName: 'workflow_run',
  payload: {
    workflow_run: {
      id: 5003, event: 'pull_request', conclusion: 'failure', head_branch: 'dependabot/pip/playwright',
      head_sha: 'sha-102', actor: { login: 'dependabot[bot]' },
      html_url: 'https://github.com/DevCoff/nexo-informatica/actions/runs/5003',
      pull_requests: [{ number: 102 }],
    },
  },
}, env.core);
assert.equal(env.issues.length, 0, 'PR para branch diferente de main deve ser ignorado');

// 4. Execução com SHA desatualizado deve ser ignorada
await executarScript(env.github, {
  ...baseCtx, eventName: 'workflow_run',
  payload: {
    workflow_run: {
      id: 5004, event: 'pull_request', conclusion: 'failure', head_branch: 'dependabot/pip/playwright-1.67.0',
      head_sha: 'sha-antigo-99', actor: { login: 'dependabot[bot]' },
      html_url: 'https://github.com/DevCoff/nexo-informatica/actions/runs/5004',
      pull_requests: [{ number: 99 }],
    },
  },
}, env.core);
assert.equal(env.issues.length, 0, 'Execução com SHA desatualizado deve ser ignorada');

// 5. Issue falsificada por terceiro contendo o marcador não pode ser alterada nem fechada pelo monitor
env.issues.push({
  number: 777,
  title: 'Issue forjada por terceiro',
  body: '<!-- nexo-monitor:pr-99 --> conteúdo externo',
  labels: ['maintenance'],
  state: 'open',
  user: { login: 'terceiro' },
});

// 6. Falha válida do PR #99 cria Issue própria (ignorando a #777) com metadados sanitizados
await executarScript(env.github, {
  ...baseCtx, eventName: 'workflow_run',
  payload: {
    workflow_run: {
      id: 5005, event: 'pull_request', conclusion: 'failure', head_branch: 'dependabot/pip/playwright-1.67.0',
      head_sha: 'sha-atual-99', actor: { login: 'dependabot[bot]' },
      html_url: 'https://github.com/DevCoff/nexo-informatica/actions/runs/5005',
      pull_requests: [{ number: 99 }],
    },
  },
}, env.core);
assert.equal(env.issues.length, 2, 'Monitor deve criar Issue própria em vez de usar Issue de terceiro');
const issueMonitor = env.issues[1];
assert.equal(issueMonitor.user.login, 'github-actions[bot]');
assert.ok(!issueMonitor.body.includes('<script>'), 'Metadados HTML deveriam ser sanitizados');
assert.ok(!issueMonitor.body.includes('[link]'), 'Colchetes markdown deveriam ser sanitizados');

// 7. Segunda falha atualiza apenas a Issue do monitor (sem duplicar e sem tocar na #777)
await executarScript(env.github, {
  ...baseCtx, eventName: 'workflow_run',
  payload: {
    workflow_run: {
      id: 5006, event: 'pull_request', conclusion: 'failure', head_branch: 'dependabot/pip/playwright-1.67.0',
      head_sha: 'sha-atual-99', actor: { login: 'dependabot[bot]' },
      html_url: 'https://github.com/DevCoff/nexo-informatica/actions/runs/5006',
      pull_requests: [{ number: 99 }],
    },
  },
}, env.core);
assert.equal(env.issues.length, 2, 'Não deveria duplicar Issue para o mesmo PR');
assert.equal(env.comments.length, 1);
assert.equal(env.comments[0].issue_number, issueMonitor.number);

// 8. Recuperação fecha apenas a Issue do monitor e mantém a #777 intacta
await executarScript(env.github, {
  ...baseCtx, eventName: 'workflow_run',
  payload: {
    workflow_run: {
      id: 5007, event: 'pull_request', conclusion: 'success', head_branch: 'dependabot/pip/playwright-1.67.0',
      head_sha: 'sha-atual-99', actor: { login: 'dependabot[bot]' },
      html_url: 'https://github.com/DevCoff/nexo-informatica/actions/runs/5007',
      pull_requests: [{ number: 99 }],
    },
  },
}, env.core);
assert.equal(issueMonitor.state, 'closed', 'Issue do monitor deveria fechar na recuperação');
assert.equal(env.issues[0].state, 'open', 'Issue #777 de terceiro não pode ser fechada');

// 9. Simulação controlada via workflow_dispatch (falha -> sem duplicidade -> recuperação)
const simCtx = res => ({
  ...baseCtx,
  eventName: 'workflow_dispatch',
  payload: { inputs: { simulacao_resultado: res, dependencia_teste: 'php', versao_teste: '8.3.99', etapa_falha_teste: 'Verificar <sintaxe> PHP' } },
});
await executarScript(env.github, simCtx('failure'), env.core);
await executarScript(env.github, simCtx('failure'), env.core);
assert.equal(env.issues.length, 3);
assert.ok(!env.issues[2].body.includes('<sintaxe>'), 'Input da simulação deveria ser sanitizado');
await executarScript(env.github, simCtx('success'), env.core);
assert.equal(env.issues[2].state, 'closed');

console.log('testes/monitor.mjs OK (9 cenários: autor, fork, base, SHA, posse, sanitização, deduplicação, recuperação e simulação)');
