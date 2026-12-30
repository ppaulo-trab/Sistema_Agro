# Frontend — Safra Viva 3.0

## 1. Diagnóstico

Antes da revisão, o projeto tinha dez módulos agrícolas HTML, mas apenas três tinham código específico de interação. A página de ganho sequer carregava JavaScript. As demais tabelas ficavam vazias. O armazenamento em `localStorage` ignorava falhas de escrita e poderia apresentar sucesso mesmo quando os dados não tinham sido salvos. Também existia repetição de estilos, marcação pouco consistente e um caractere perdido na página de ganho.

## 2. Organização atual

O frontend continua em **HTML, CSS e JavaScript puro**, sem necessidade de Node.js para uso normal, nem de biblioteca de interface. O diretório `java/` foi mantido para preservar a estrutura do repositório original. Apesar desse nome, os arquivos são **JavaScript**, não Java.

| Arquivo | Responsabilidade |
|---|---|
| `html/*.html` | Estrutura semântica, navegação, formulários, tabelas e ligação aos scripts. |
| `css/app.css` | Identidade visual compartilhada e componentes responsivos, sob a responsabilidade de UI/UX. |
| `java/dados.js` | Modelos de exemplo, funções de cálculo e formatação, estado em memória. |
| `java/conta-api.js` | Cliente HTTP compartilhado, cabeçalho de proteção, cookie da sessão e logout. |
| `java/autenticacao.js` | Apresentação inicial e alternância de login/cadastro na mesma página, validação de confirmação de senha e feedback. |
| `java/navegacao.js` | Menu lateral recolhível, preferência visual local e navegação móvel com gerenciamento de foco. |
| `java/fazendas.js` | Lista de fazendas do usuário, criação de propriedade e navegação. |
| `java/app.js` | Contexto explícito da fazenda, carregamento da API, revisão, seletor de propriedades e utilitários. |
| `java/home.js` | Indicadores da fazenda, alertas de estoque/revisão e gerenciamento dos dados. |
| `java/cadastro.js` | Cadastro de safras e geração de cronograma válido. |
| `java/producao.js` | Listagem de talhões e exclusão de safra e insumos dependentes. |
| `java/cronograma.js` | Seleção da safra, etapas, progresso temporal, adição e remoção. |
| `java/insumos.js` | Módulo compartilhado por Pragas e Fertilizantes: filtro, cadastro, edição, remoção, lista de compras e cálculo de quantidades. |
| `java/custos.js` | Custos por categoria, edição e totais por hectare. |
| `java/ganho.js` | Simulação de três cenários e persistência de estimativas. |
| `java/maquinario.js` | Cadastro, edição de horas/status, registro de revisão e remoção. |
| `java/fornecedores.js` | Cadastro, pesquisa sem acentos, filtro por categoria e remoção. |

## 3. Fluxo da aplicação

1. O usuário abre login.html e escolhe Entrar ou Criar conta. O formulário escolhido aparece na mesma página; registro.html continua aceito como acesso direto ao cadastro. A sessão fica num cookie HttpOnly emitido pelo servidor.
2. Em fazendas.html, são exibidas exclusivamente propriedades retornadas pela API para a conta atual.
3. O cadastro POST /api/farms cria uma propriedade vazia e abre home.html?fazenda=ID.
4. Cada módulo carrega a fazenda explícita na URL; links passam esse mesmo contexto. O seletor no topo permite trocar de propriedade e o link Minhas fazendas retorna à lista.
5. `carregarConta()` verifica que a fazenda pertence à conta. O servidor também verifica independentemente em cada leitura e escrita.
6. Uma alteração chama `alterar()`, clona o estado, valida, envia PUT /api/farms/ID/state junto com a revisão, e atualiza a tela somente após sucesso. Erros 401 exigem login, 404 impede acesso e 409 pede recarga.
7. Limpar/restaurar exemplos afeta somente a propriedade selecionada e preserva seu nome.
8. Nenhum dado antigo de localStorage é importado automaticamente. A importação da versão 2.0 é explícita pelo utilitário local.

Os IDs de fazenda não são credenciais; o servidor resolve a conta pelo cookie, não por um campo fornecido pelo JavaScript.

Exemplo:

```javascript
const estado = await contaApi('/api/farms/1/state');
const copia = JSON.parse(JSON.stringify(estado.data));
copia.fazenda = 'Fazenda Nova';
await contaApi('/api/farms/1/state','PUT',{data:copia,revision:estado.revision});
```

## 4. Explicação de funções e decisões técnicas

- `esc(texto)`: substitui os caracteres especiais que poderiam alterar o HTML. É aplicada a conteúdo digitado pelo usuário antes de interpolá-lo em tabelas. Mensagens e status também usam `textContent` quando não precisam renderizar links.
- `lerTexto()` e `lerNumero()`: tratam espaços em branco, campos não preenchidos, validade dos controles HTML e valores numéricos não negativos. A API repete a validação de forma independente.
- `soma(lista, função)`: agrega valores de uma coleção com `reduce`, utilizada em receitas, custos e alertas.
- `novoId(estado)`: incrementa o contador já persistido, garantindo que o próximo registro receba um novo identificador; a API verifica se o contador e as relações estão consistentes.
- `custoInsumos(safra, tipo)`: usa `WeakMap` para indexar o custo de insumos por safra e tipo, em vez de filtrar a lista inteira repetidas vezes para cada safra. Um estado confirmado substitui a lista antiga; o novo índice é criado sob demanda.
- `cicloEtapas()`: adapta a etapa de plantio a ciclos curtos e só gera tratos culturais se as datas permitirem, evitando intervalo invertido.
- `aoAlterarCampo()` e `aoClicarBotao()`: usam delegação de eventos nas tabelas. Assim, os ouvintes não são recriados para cada linha quando a tabela é atualizada.
- `iniciar()`: centraliza as tarefas comuns de carregamento dos dez módulos agrícolas. Não há scripts duplicados para fertilizantes e defensivos.

## 5. Regras dos cálculos

- Produção estimada = área × produtividade.
- Receita estimada = produção × preço unitário.
- Custo de produção = custos informados + quantidade necessária × preço dos insumos de cada tipo.
- Falta de estoque = máximo entre zero e (quantidade necessária − existente).
- Custo da compra pendente = falta × preço unitário.
- Lucro projetado = receita − custo de produção.
- Custo por hectare = custo ÷ área; preço de equilíbrio = custo ÷ produção (quando produção é maior que zero).
- Margem = lucro ÷ receita × 100, quando há receita.
- Cenários de ganho: produtividade −10%, base e +10%, com preço e custos constantes. São simulações, não previsões garantidas.
- Revisão de máquina = intervalo − (horas atuais − horas da última revisão).
- Andamento do cronograma = proporção dos dias transcorridos no intervalo planejado; não afirma que uma etapa foi efetivamente concluída.
- A calculadora de insumos multiplica uma dose fornecida pelo usuário pela área informada. Não recomenda produtos ou doses.

## 6. UX, validação e limites

A navegação possui `aria-current`, links para pular ao conteúdo, cabeçalhos de tabela, rótulos explícitos, campos com limites HTML e regiões de feedback. Tabelas podem ter rolagem horizontal. A interface fornece estados vazios, confirmação para exclusões e substituição de todos os dados, e nunca afirma sucesso antes da API.

A edição é local e direcionada às funcionalidades originais. Safras e fornecedores podem ser cadastrados/removidos, mas não têm edição completa de todos os atributos nesta versão. Custos, estimativas, quantidades/preço de insumos e horas/status de equipamentos possuem edição própria. A opção de criação automática transforma as datas de cadastro em etapas; quando desmarcada, a página de cronograma permite criá-las manualmente.

Não há suporte offline ou sincronização via internet; o login é local. O aplicativo precisa do servidor em execução; abrir apenas o HTML pelo explorador de arquivos não é suficiente. O endpoint atual persiste uma fotografia completa e validada do estado. Isso simplifica a migração e as operações desta versão, mas em projeto grande/multiusuário seria recomendável criar endpoints específicos por entidade, paginação e fortalecer autenticação para produção.

## 7. Testes

Em Node.js 18 ou superior:

```bash
node --test tests/frontend.test.js
```

A suíte de sete testes verifica cálculos, ciclo curto, escape de HTML, execução dos scripts dos dez módulos agrícolas em DOM simulado, operações sobre a API real e SQLite temporário, revisão concorrente, autenticação, cadastro de fazendas, isolamento entre propriedades, os estados do menu lateral no desktop e no celular, e a alternância dos formulários de acesso sem navegação. Não instala dependências. O navegador Chromium não estava disponível no ambiente de desenvolvimento, portanto esses testes não equivalem a uma verificação visual ou a todos os comportamentos nativos dos controles de navegador. A inspeção manual em desktop e celular permanece recomendada.
