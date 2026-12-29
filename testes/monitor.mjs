// Valida a lógica inline de .github/workflows/monitor-dependabot.yml em simulação controlada,
// sem chamadas externas, garantindo detecção de falha, prevenção de duplicidade e registro de recuperação.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const yml = readFileSync('.github/workflows/monitor-dependabot.yml', 'utf8');
assert.ok(!yml.includes('actions/checkout'), 'Workflow privilegiado não deve fazer checkout de código do PR');
assert.ok(!yml.includes('pull_request_target'), 'Workflow não deve usar pull_request_target');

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
  const prs = new Map([
    [99, { number: 99, title: 'chore(deps): bump playwright from 1.66.1 to 1.67.0', html_url: 'https://github.com/DevCoff/nexo-informatica/pull/99', user: { login: 'dependabot[bot]' } }],
    [100, { number: 100, title: 'feat: alteracao manual', html_url: 'https://github.com/DevCoff/nexo-informatica/pull/100', user: { login: 'DevCoff' } }],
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
                { name: 'Executar testes de responsividade nas 6 resoluções (Python testes/loja.py)', conclusion: 'failure' },
              ],
            }],
          },
        }),
      },
      issues: {
        listForRepo: async ({ state }) => ({ data: issues.filter(i => i.state === state) }),
        create: async ({ title, body, labels }) => {
          const novo = { number: issues.length + 1, title, body, labels, state: 'open' };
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

// 1. PR comum (não Dependabot) deve ser ignorado
await executarScript(env.github, {
  ...baseCtx,
  eventName: 'workflow_run',
  payload: {
    workflow_run: {
      id: 5001, event: 'pull_request', conclusion: 'failure', head_branch: 'feature/outra',
      actor: { login: 'DevCoff' }, html_url: 'https://github.com/DevCoff/nexo-informatica/actions/runs/5001',
      pull_requests: [{ number: 100 }],
    },
  },
}, env.core);
assert.equal(env.issues.length, 0, 'PR não-Dependabot não deveria abrir Issue');

// 2. Primeira falha em PR do Dependabot cria exatamente 1 Issue objetiva
await executarScript(env.github, {
  ...baseCtx,
  eventName: 'workflow_run',
  payload: {
    workflow_run: {
      id: 5002, event: 'pull_request', conclusion: 'failure', head_branch: 'dependabot/pip/playwright-1.67.0',
      actor: { login: 'dependabot[bot]' }, html_url: 'https://github.com/DevCoff/nexo-informatica/actions/runs/5002',
      pull_requests: [{ number: 99 }],
    },
  },
}, env.core);
assert.equal(env.issues.length, 1);
assert.ok(env.issues[0].body.includes('playwright'));
assert.ok(env.issues[0].body.includes('1.66.1 -> 1.67.0'));
assert.ok(env.issues[0].body.includes('testes/loja.py'));
assert.ok(env.issues[0].body.includes('não foram alterados'));

// 3. Segunda falha no mesmo PR atualiza a Issue existente sem duplicar
await executarScript(env.github, {
  ...baseCtx,
  eventName: 'workflow_run',
  payload: {
    workflow_run: {
      id: 5003, event: 'pull_request', conclusion: 'failure', head_branch: 'dependabot/pip/playwright-1.67.0',
      actor: { login: 'dependabot[bot]' }, html_url: 'https://github.com/DevCoff/nexo-informatica/actions/runs/5003',
      pull_requests: [{ number: 99 }],
    },
  },
}, env.core);
assert.equal(env.issues.length, 1, 'Não deveria duplicar Issue para o mesmo PR');
assert.equal(env.comments.length, 1);
assert.ok(env.comments[0].body.includes('5003'));

// 4. Execução posterior aprovada registra recuperação e encerra a Issue
await executarScript(env.github, {
  ...baseCtx,
  eventName: 'workflow_run',
  payload: {
    workflow_run: {
      id: 5004, event: 'pull_request', conclusion: 'success', head_branch: 'dependabot/pip/playwright-1.67.0',
      actor: { login: 'dependabot[bot]' }, html_url: 'https://github.com/DevCoff/nexo-informatica/actions/runs/5004',
      pull_requests: [{ number: 99 }],
    },
  },
}, env.core);
assert.equal(env.issues[0].state, 'closed', 'Issue deveria fechar após recuperação');
assert.equal(env.comments.length, 2);
assert.ok(env.comments[1].body.includes('Recuperação registrada'));

// 5. Simulação controlada via workflow_dispatch (falha -> sem duplicidade -> recuperação)
const simCtx = res => ({
  ...baseCtx,
  eventName: 'workflow_dispatch',
  payload: { inputs: { simulacao_resultado: res, dependencia_teste: 'php', versao_teste: '8.3.99', etapa_falha_teste: 'Verificar sintaxe PHP' } },
});
await executarScript(env.github, simCtx('failure'), env.core);
await executarScript(env.github, simCtx('failure'), env.core);
assert.equal(env.issues.length, 2, 'Simulação controlada deveria criar 1 Issue e atualizar na repetição');
await executarScript(env.github, simCtx('success'), env.core);
assert.equal(env.issues[1].state, 'closed', 'Simulação controlada deveria fechar Issue na recuperação');

console.log('testes/monitor.mjs OK (5 cenários: isolamento, criação, deduplicação, recuperação e simulação)');
