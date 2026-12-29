import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import vm from 'node:vm';

const dados=JSON.parse(readFileSync('public/produtos.json'));
assert.equal(dados.length,50);
assert.equal(new Set(dados.map(p=>p.id)).size,50);
for(const p of dados) {
  assert.ok(Number.isInteger(p.centavos) && p.centavos>0);
  assert.ok(existsSync('public/img/'+p.imagem+'.svg'));
}

// Simula somente os elementos que a lógica usa, sem validar o layout.
let salvo=null;
for (const arquivo of ['public/loja.js','dist/Nexo.html']) {
  const elementos={};
  const listeners={};
  const criarEl=()=>({
    value:'',innerHTML:'',textContent:'',
    close(){this.open=false;this.onclose?.()},
    showModal(){this.open=true},
    setAttribute(k,v){this[k]=v},
    removeAttribute(k){delete this[k]},
    querySelector:()=>null,
    addEventListener(){},
  });
  const document={
    body:{dataset:{}},
    createElement:()=>({get innerHTML(){return this.textContent}}),
    querySelector:s=>elementos[s]??=criarEl(),
    querySelectorAll:()=>[],
    addEventListener:(k,f)=>listeners[k]=f,
  };
  const win={scrollTo(){}};
  const contexto=vm.createContext({
    document,window:win,location:{hash:''},
    fetch:async()=>({ok:true,json:async()=>dados}),
    localStorage:{getItem:()=>salvo,setItem:(_,v)=>salvo=v},
    setTimeout(){},clearTimeout(){},
  });
  const executar=s=>vm.runInContext(s,contexto);
  if (arquivo.endsWith('html')) {
    const codigo=readFileSync(arquivo,'utf8');
    executar(codigo.split('<script>')[1].split('</script>')[0]);
  } else {
    executar(readFileSync('public/js/institucional.js','utf8'));
    executar(readFileSync('public/js/contato.js','utf8'));
    executar(readFileSync('public/js/conta.js','utf8'));
    executar(readFileSync('public/js/pedidos.js','utf8'));
    executar(readFileSync('public/js/admin.js','utf8'));
    executar(readFileSync('public/js/pwa.js','utf8'));
    executar(readFileSync('public/loja.js','utf8'));
  }
  await new Promise(r=>setImmediate(r));

  // Vitrine e build portátil
  assert.equal(executar('categorias.length'),4);
  assert.ok(elementos['#conteudo'].innerHTML.includes('Headphone Orbit'));
  if(arquivo.endsWith('html')) {
    assert.ok(elementos['#conteudo'].innerHTML.includes('data:image/svg+xml'));
    assert.ok(!elementos['#conteudo'].innerHTML.includes('src="img/'));
  }
  assert.equal(elementos['#atalhos'].innerHTML.match(/data-cat=/g).length,4);

  // Menu, categorias e busca
  executar('abrir.onclick()');
  assert.equal(elementos['#menu'].open,true);
  executar("location.hash='#catalogo';busca.value='fone'");
  listeners.click({target:{closest:()=>({dataset:{cat:'Componentes'}})}});
  assert.equal(elementos['#menu'].open,false);
  assert.equal(elementos['#abrir']['aria-expanded'],'false');
  assert.equal(elementos['#conteudo'].innerHTML.match(/<article/g).length,12);
  executar("escolherCategoria('');location.hash=''");
  executar('busca.value="mecanico";catalogo()');
  assert.equal(elementos['#conteudo'].innerHTML.match(/<article/g).length,1);

  // Páginas institucionais (Sobre, FAQ e Contato)
  executar("location.hash='#sobre';render()");
  assert.ok(elementos['#conteudo'].innerHTML.includes('Sobre a Nexo Informática'));
  assert.ok(elementos['#conteudo'].innerHTML.includes('Missão'));
  executar("location.hash='#faq';render()");
  const qtdPerguntas=(elementos['#conteudo'].innerHTML.match(/<details/g)||[]).length;
  assert.ok(qtdPerguntas>=10 && qtdPerguntas<=15);
  executar("location.hash='#contato';render()");
  assert.ok(elementos['#conteudo'].innerHTML.includes('id="form-contato"'));
  const errosInvalidos=executar("window.NexoContato.validarCampos({nome:'A',email:'invalido',assunto:'Oi',mensagem:'curta'})");
  assert.equal(Object.keys(errosInvalidos).length,4);
  const errosValidos=executar("window.NexoContato.validarCampos({nome:'Ana Silva',email:'ana@exemplo.com',assunto:'Dúvida sobre catálogo',mensagem:'Gostaria de saber mais sobre os itens fictícios.'})");
  assert.equal(Object.keys(errosValidos).length,0);

  // Modal de produto com quantidade e controle de estoque
  executar("location.hash='#inicio';render()");
  listeners.click({target:{closest:()=>({dataset:{ver:'2'}})}});
  assert.equal(elementos['#detalhe'].open,true);
  assert.ok(elementos['#detalhe'].innerHTML.includes('Especificações disponíveis'));
  assert.ok(elementos['#detalhe'].innerHTML.includes('data-fav="2"'));
  listeners.click({target:{closest:()=>({dataset:{modalQtd:'1'}})}});
  assert.equal(executar('qtdModal'),2);
  listeners.click({target:{closest:()=>({dataset:{add:'2',origem:'modal'}})}});
  assert.equal(executar('total()'),49980);

  // Limite de estoque e simulação de pedido
  executar('alterar(1,3);alterar(1,1)');
  assert.equal(executar('estado.sacola[1]'),3);
  executar('alterar(1,-3);alterar(2,-1);revisao()');
  assert.equal(executar('total()'),24990);
  listeners.click({target:{closest:()=>({dataset:{confirmar:''}})}});
  assert.equal(JSON.parse(salvo).pedidos[0].total,24990);
  assert.equal(executar('total()'),0);
  console.log(arquivo,'OK');
}
