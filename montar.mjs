// Gera uma cópia portátil para conferir a interface sem instalar PHP.
import {readFileSync, mkdirSync, writeFileSync} from 'node:fs';
const ler = nome => readFileSync('public/'+nome,'utf8');
const dados = ler('produtos.json');
const imagens = {};
for (const {imagem} of JSON.parse(dados)) {
  imagens[imagem] = 'data:image/svg+xml;base64,'+Buffer.from(ler('img/'+imagem+'.svg')).toString('base64');
}
const scripts = JSON.parse(ler('js/manifesto-scripts.json'));
const blocos = scripts.map(rel => {
  const codigo = ler(rel);
  if (rel === 'js/catalogo/vitrine.js') {
    return codigo
      .replace('img/${encodeURIComponent(p.imagem)}.svg','${imagens[p.imagem]}')
      .replaceAll('img/fone.svg','${imagens.fone}');
  }
  if (rel !== 'loja.js') return codigo;
  return codigo.replace(/const res=await fetch[\s\S]*?produtos=await res.json\(\);/,'produtos='+dados+';');
});
const pagina = ler('index.html')
  .replace('<link rel="stylesheet" href="estilo.css">',()=>'<style>'+ler('estilo.css')+'</style>')
  .replace(/<link rel="(?:manifest|apple-touch-icon)"[^>]*>\r?\n?/g,'')
  .replace(/<script defer src="[^"]+"><\/script>\r?\n?/g,'')
  .replace('<body>','<body data-modo="portatil">')
  .replace('</body>',()=>'<script>const imagens='+JSON.stringify(imagens)+';\n'+blocos.join('\n')+'</script></body>');
mkdirSync('dist',{recursive:true});
writeFileSync('dist/Nexo.html',pagina);
