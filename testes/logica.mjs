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
  const document={
    body:{dataset:{}},
    createElement:()=>({get innerHTML(){return this.textContent}}),
    querySelector:s=>elementos[s]??={value:'',close(){this.open=false;this.onclose?.()},showModal(){this.open=true},setAttribute(k,v){this[k]=v}},
    querySelectorAll:()=>[],addEventListener:(k,f)=>listeners[k]=f,
  };
  const contexto=vm.createContext({document,location:{hash:''},window:{scrollTo(){}},
    fetch:async()=>({ok:true,json:async()=>dados}),localStorage:{getItem:()=>salvo,setItem:(_,v)=>salvo=v},
    setTimeout(){},clearTimeout(){}});
  const executar=s=>vm.runInContext(s,contexto);
  const codigo=readFileSync(arquivo,'utf8');
  executar(arquivo.endsWith('html')?codigo.split('<script>')[1].split('</script>')[0]:codigo);
  await new Promise(r=>setImmediate(r));
  assert.equal(executar('categorias.length'),4);
  assert.ok(elementos['#conteudo'].innerHTML.includes('Headphone Orbit'));
  if(arquivo.endsWith('html')) {
    assert.ok(elementos['#conteudo'].innerHTML.includes('data:image/svg+xml'));
    assert.ok(!elementos['#conteudo'].innerHTML.includes('src="img/'));
  }
  assert.equal(elementos['#atalhos'].innerHTML.match(/data-cat=/g).length,4);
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
  executar('alterar(2,1);alterar(2,1)');
  assert.equal(executar('total()'),49980);
  executar('alterar(1,3);alterar(1,1)');
  assert.equal(executar('estado.sacola[1]'),3);
  executar('alterar(1,-3);alterar(2,-1);revisao()');
  assert.equal(executar('total()'),24990);
  listeners.click({target:{closest:()=>({dataset:{confirmar:''}})}});
  assert.equal(JSON.parse(salvo).pedidos[0].total,24990);
  assert.equal(executar('total()'),0);
  console.log(arquivo,'OK');
}
