# Engrenagens Helicoidais e Cônicas — modelagem paramétrica e exportação STEP

Webapp para configurar um par de engrenagens — **cilíndricas helicoidais externas (eixos
paralelos, 0°)** ou **cônicas de dentes retos (eixos concorrentes a 90°)** —, validar a geometria, ver o conjunto girando em 3D e exportar **sólidos B-rep em STEP** (cada peça
ou o conjunto montado) para Fusion 360, SolidWorks, FreeCAD etc.

Roda no navegador. Não precisa de Node nem de compilação, só de Python para servir os arquivos.

## Como executar

Dê duplo clique em **`iniciar.bat`**: ele sobe o servidor e abre o navegador. Ou, num terminal,
**dentro da pasta `engrenagens-helicoidais`**:

```powershell
python tools/serve.py
```

Abra <http://127.0.0.1:8770/> no Chrome, Edge ou Firefox.

- Na **primeira** abertura o navegador baixa o Three.js (~1 MB) e o núcleo CAD OCCT (~23 MB) da CDN
  jsDelivr/esm.sh. Depois disso tudo fica no cache. Para usar sem internet, veja *Uso offline*.
- Não abra o `index.html` com duplo clique (`file://`): módulos ES e Web Workers exigem um servidor.
- `python -m http.server 8770` também funciona para o app. O `tools/serve.py` acrescenta apenas a
  gravação dos STEP de teste em `tests/output/`.

## Como usar

| Área | O que faz |
|---|---|
| **Tipo de par** | *Helicoidal · eixos paralelos (0°)* ou *Cônica reta · eixos a 90°*. Cada tipo guarda os seus últimos parâmetros válidos; os campos que não se aplicam ficam ocultos. |
| **Parâmetros do engrenamento** | mₙ, αₙ, β e folga jₙ, comuns às duas engrenagens (exigência física do engrenamento). |
| **Distância entre centros** | *Calculada*: a sai de x₁ + x₂. *Manual*: você digita a e o app calcula o deslocamento de perfil x₂ = Σx − x₁ que a torna possível, mantendo folga de pé de 0,25·mₙ (encurtando o adendo quando preciso). |
| **Engrenagem 1 / 2** | z (ou diâmetro externo desejado, com z calculado e arredondado e o dₐ real informado), sentido da hélice (a 2 é sempre oposta), deslocamento x, largura b, furo. |
| **Vista 3D** | Arrastar = girar, roda = zoom, botão direito = mover. Mostra conjunto, Eng. 1 ou Eng. 2. "Enquadrar" reposiciona a câmera. |
| **Simulação** | Pausar/girar, reiniciar e velocidade (−60 a 60 rpm na Eng. 1). A Eng. 2 gira em sentido oposto com ω₂ = −ω₁·z₁/z₂. |
| **STEP** | Eng. 1, Eng. 2 ou Conjunto (Eng. 2 posicionada em X = a, já engrenada). Unidade mm. |
| **Verificações** | Erros (vermelho) impedem gerar e exportar a geometria. Avisos (amarelo) e notas (azul) apenas informam. Campos com problema ficam destacados. |

No modo **cônico** os campos são: módulo externo m (medido no calcanhar), ângulo de pressão α,
folga jₙ, z₁ e z₂, largura do dente b (comum às duas), deslocamento x₂ do pinhão (x₁ = −x₂),
furo e cubo traseiro opcional (comprimento e diâmetro) de cada engrenagem. Os ângulos dos cones
saem de tan δ₁ = z₁/z₂ (Σ = 90°).

Os parâmetros válidos ficam salvos no navegador (localStorage). "Restaurar padrão" volta ao exemplo inicial.

### Referencial dos modelos exportados

- Eixo de cada engrenagem = **Z**; plano médio da largura em Z = 0.
- Eng. 1 no centro (0, 0, 0), com o dente nº 0 centrado no eixo +X no plano médio.
- No conjunto, a Eng. 2 fica em (a, 0, 0), girada para que um vão receba esse dente.
- Hélice **à direita** = o dente gira no sentido anti-horário ao subir em +Z.

**Cônicas:** o ápice dos cones fica na origem. Eixo da Eng. 1 = +Z (a peça fica em Z > 0, com o
cone traseiro mais longe do ápice); no conjunto, o eixo da Eng. 2 = +X (girada +90° em torno de Y,
depois de girada no próprio eixo para encaixar). Nas exportações individuais cada cônica usa o
próprio eixo Z.

## Modelo geométrico

As relações seguem ISO 21771 / DIN 3960, com perfil de referência ISO 53 (hₐ* = 1, h_f* = 1,25).

- mₜ = mₙ/cos β · αₜ = atan(tan αₙ / cos β) · d = z·mₜ · d_b = d·cos αₜ
- inv αwₜ = inv αₜ + 2·tan αₙ·(x₁+x₂)/(z₁+z₂) · a = a₀·cos αₜ / cos αwₜ
- hₐ = mₙ(1 + x − k), com k = Σx − (a − a₀)/mₙ (encurtamento) · h_f = mₙ(1,25 − x)
- Flanco: **evolvente exata** do círculo de base até o topo. A espessura no primitivo é
  sₜ = mₜ(π/2 + 2x·tan αₙ) − jₜ/2.
- Pé: abaixo do círculo de base o flanco continua radial e termina num arredondamento circular
  tangente ao círculo de pé (raio ≤ 0,38·mₙ). Isto é uma **simplificação**: não é o trocoide
  exato da fresa. Por isso o app avisa quando a combinação z/x sofreria rebaixamento.
- Hélice: a seção gira φ = b·tan β / r ao longo da largura (varredura com hélice auxiliar no OCCT).
  Os flancos 3D são helicoides evolventes reais.

### Cônicas retas (90°)

Proporções ISO 23509 / DIN 3971 (profundidade decrescente), medidas no calcanhar:

- d = m·z · tan δ₁ = z₁/z₂ · Re = d/(2·sin δ) · Ri = Re − b
- hₐ = m(1 + x) · h_f = m(1,25 − x) · θₐ = atan(hₐ/Re) · θ_f = atan(h_f/Re) · δₐ = δ + θₐ · δ_f = δ − θ_f
- Flanco: **evolvente esférica** (sin δ_b = sin δ·cos α), a forma exata para cônicas conjugadas.
  Cada flanco é uma superfície cônica com vértice no ápice: as seções em raios diferentes são a
  mesma curva em escala. Abaixo do cone de base o flanco segue um plano meridiano (mesma
  simplificação do pé das helicoidais).
- Razão de contato e rebaixamento avaliados nas engrenagens virtuais de Tredgold (zᵥ = z/cos δ).
- Interferência: varredura de um passo (120 posições) na esfera de raio Re, testando cada
  ponto do contorno de uma contra o material da outra.
- Sólido CAD: o contorno de um setor (um dente) é projetado do ápice num plano; um loft
  **regrado** entre esse contorno e uma cópia em escala gera flancos que passam exatamente pelo
  ápice. O setor é recortado pelo corpo de revolução (cones traseiro e frontal, cubo), as z
  cópias são costuradas num sólido, as faces de mesmo domínio são unificadas e, por último,
  sai o furo.

Verificações específicas: b ≥ Re/2 erro, b > Re/3 ou > 10·m aviso; δₐ ≥ 89° erro; dente
pontiagudo erro e topo < 0,25·m aviso; vão fechado no pé erro; rebaixamento (zᵥ) aviso; aro
entre furo e pé interno < 0,5·m erro, < 1,5·m aviso; cubo ≤ furo + m ou maior que o pé
externo erro; cubo que colide com a outra engrenagem erro; εα < 1 erro, < 1,2 aviso;
penetração na varredura > 10⁻⁴·m erro.

### Verificações implementadas (helicoidais)

| Verificação | Critério | Resultado |
|---|---|---|
| Consistência das entradas | faixas, números válidos, z inteiro ≥ 5 | erro |
| Compatibilidade de módulo / αₙ / β | impostos por construção (valores únicos) | — |
| Sentido das hélices | a Eng. 2 é sempre oposta | — |
| z × diâmetros | z calculado do dₐ desejado; dₐ real informado | nota |
| Distância entre centros | a ≥ a₀·cos αₜ; x₂ resultante em −1…2 | erro |
| Folga de pé | a − rₐ₁ − r_f₂ ≥ 0 (e vice-versa) | erro |
| Interferência evolvente | contato precisa ocorrer acima do início da evolvente | erro |
| Interferência numérica | varredura de 1 passo (120 posições) testando cada ponto do contorno de uma contra o material da outra | erro se > 10⁻⁴·mₙ |
| Razão de contato | εα < 1 erro, < 1,2 aviso; εβ < 1 nota | erro/aviso |
| Espessura no topo | ≤ 0 erro (pontiagudo); < 0,25·mₙ aviso | erro/aviso |
| Vão no pé | flancos vizinhos não podem se cruzar | erro |
| Rebaixamento (undercut) | x < 1 − z·sin²αₜ/(2·cos β) | aviso |
| Furo / aro | aro < 0,5·mₙ erro, < 2·mₙ aviso | erro/aviso |
| Tamanhos | secundária maior que a principal | aviso |

## Arquitetura

```text
index.html            interface (painel, vista 3D, resultados)
css/app.css
src/
  main.js             liga formulário → cálculo → relatório / vista / exportação
  math/               cálculos puros, sem dependências
    design.js         escolhe o cálculo conforme o tipo de par
    gear.js           helicoidais: dimensões, deslocamentos, distância entre centros, validações
    bevel.js          cônicas: cones, evolvente esférica, validações, varredura de interferência
    profile.js        perfil transversal exato (arcos, retas, evolventes), área, penetração
    interference.js   varredura numérica de interferência
  view/               Three.js
    gear-mesh.js      malha helicoidal a partir do perfil (mesma fonte do sólido CAD)
    bevel-mesh.js     malha cônica a partir do contorno esférico
    scene.js          câmera, luzes, simulação de rotação
  ui/
    form.js           leitura/escrita dos campos, destaque de erros
    report.js         mensagens e tabela de parâmetros
  cad/                OCCT (WebAssembly) via replicad
    deps.js           URLs das bibliotecas (versões fixas)
    occt.js           carregamento único do OCCT
    gear-solid.js     sólido B-rep helicoidal (arcos exatos + B-spline + varredura) e STEP
    bevel-solid.js    sólido B-rep cônico (setor por loft regrado, costurado)
    cad-worker.js     Web Worker que gera o STEP sem travar a interface
    cad-client.js     API da thread principal para o worker
tests/
  index.html          página de testes (cálculos + CAD)
  math.test.js, bevel.test.js, cad.test.js, harness.js
  freecad_check.py    conferência dos STEP no FreeCAD
tools/serve.py        servidor local (+ gravação de STEP de teste)
```

Bibliotecas: [Three.js](https://threejs.org) 0.187 (vista), [replicad](https://replicad.xyz) 1.2.2 +
replicad-opencascadejs 1.2.1 (OCCT 7.x compilado para WebAssembly: sólidos e STEP).

## Testes

1. Com o servidor rodando (`python tools/serve.py`), abra <http://127.0.0.1:8770/tests/>.
   - **Cálculos:** evolvente, casos de referência (engrenagem reta m2 z20; exemplo KHK com
     mₙ 3, β 30°, z 12/60, Σx 0,09809 → a = 125 mm), z a partir de dₐ, cada validação, continuidade
     do contorno, área exata, varredura de interferência e desempenho.
   - **CAD:** convenção de torção, sólidos válidos (BRepCheck) com volume igual à área exata × b,
     fase da hélice igual à da malha 3D, desvio do flanco em relação à hélice evolvente exata
     (< 1 µm), conjunto montado sem intersecção (e detecção quando as hélices estão erradas),
     STEP com superfícies B-spline em mm e reimportação com o mesmo volume, worker e desempenho.
   - **Cônicas:** referência m 3, z 40/20 (δ₁ = 63,435°, Re = 67,082 mm), propriedade da
     evolvente esférica, preset sem interferência, detecção de fase errada e dente engrossado,
     validações; sólidos válidos com volume igual à integração exata independente, cubo,
     desvio do flanco em relação à evolvente esférica exata (< 1 µm), conjunto sem intersecção
     (e colisão detectada com a fase errada), STEP pelo worker e reimportação.
   - Os testes de gravação salvam os STEP em `tests/output/` (6 helicoidais + 6 cônicos).
2. Conferência no FreeCAD:

```powershell
& "C:\Program Files\FreeCAD 1.1\bin\freecadcmd.exe" tests\freecad_check.py
```

   O resultado também fica em `tests/output/freecad_report.txt`, porque o `freecadcmd` nem sempre
   mostra a saída no terminal. O código de saída é 0 quando tudo passa.

## Uso offline

Baixe para `vendor/`:

- `replicad_single.js` e `replicad_single.wasm` de `https://cdn.jsdelivr.net/npm/replicad-opencascadejs@1.2.1/dist/`
- `replicad.js` de `https://cdn.jsdelivr.net/npm/replicad@1.2.2/dist/replicad.js`
- `three.module.js` e `examples/jsm/controls/OrbitControls.js` do pacote `three@0.187.0`

Depois aponte `src/cad/deps.js` e o `importmap` do `index.html` para esses arquivos locais.

## Limitações conhecidas

- Pares: helicoidal externo com eixos paralelos (0°) e cônico de dentes retos a 90°. Não há
  cônicas espirais/Zerol, ângulo entre eixos diferente de 90°, coroa interna nem eixos reversos
  (hélice cruzada).
- Cônicas: as arestas onde o flanco encontra os cones traseiro e frontal são curvas de interseção
  aproximadas pelo OCCT (tolerância de até ~2 µm). Os testes aceitam diferença relativa de
  volume de até 5×10⁻⁵ ao reabrir o STEP (medido: até 1,6×10⁻⁵ no FreeCAD, ≈ 0,04 mm³ numa
  peça de 2500 mm³).
- O pé do dente é radial + arredondamento, não o trocoide gerado pela fresa (ver *Modelo
  geométrico*). Para z baixo sem deslocamento, siga o aviso de rebaixamento.
- O STEP do conjunto tem alguns MB, porque cada flanco é uma superfície B-spline varrida.
- Não há modificações de perfil (alívio de ponta, abaulamento) nem cálculo de resistência.
