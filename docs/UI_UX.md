# Agente 3 — Interface (UI) e experiência (UX)

## Objetivo

Transformar o protótipo acadêmico em um painel de gestão agrícola consistente, responsivo e acessível, sem alterar a identidade temática do Safra Viva. A prioridade é permitir que o produtor consulte e registre informações com menos esforço, tanto no computador quanto no celular.

## Antes e depois

| Antes | Depois |
|---|---|
| Navegação horizontal extensa e banner repetido em quase todas as telas | Menu lateral recolhível no desktop, com página atual destacada; gaveta lateral no celular |
| Dez folhas CSS quase iguais | Uma folha compartilhada, `css/app.css`, que centraliza os componentes e regras responsivas |
| Conteúdo com hierarquia relativamente plana | Títulos, seções, indicadores e ações principais diferenciados por hierarquia visual |
| Formulários lineares com campos repetidamente separados | Grupos de campos relacionados e colunas responsivas, respeitando labels e campos obrigatórios |
| Tabelas com bordas em todas as células | Tabelas de leitura mais leve, cabeçalho destacado, números alinhados e rolagem horizontal localizada |
| Avisos pouco padronizados | Mensagens de erro, sucesso e estados de estoque/revisão com texto e cor |

## Sistema visual

- Verde escuro (`#163c29`) identifica a marca e a navegação; verde ação (`#23613e`) é usado em botões primários.
- Verde claro (`#d9edb7`) destaca a página atual e ações no painel destacado.
- Fundo neutro esverdeado (`#f5f7f3`) diferencia os cartões brancos. Bordas sutis reduzem a poluição visual.
- Amarelo escuro indica atenção; vermelho indica erro, falta e ação destrutiva. A cor sempre acompanha texto.
- A tipografia utiliza fontes do sistema, sem downloads de fontes ou bibliotecas; o projeto funciona localmente.
- Tokens CSS (variáveis em `:root`) facilitam manutenção de cor, borda e espaçamento.

## Componentes de interface

- `.app-shell`, `.sidebar`, `.workspace`: a estrutura principal separa navegação de conteúdo.
- `.topbar`, `.status-pill`: contexto e estado de comunicação com o sistema.
- `.page-heading`: título e descrição do módulo com ação principal.
- `.hero`, `.kpi-grid`, `.kpi-card`: visão geral com indicadores, usando a arte do campo que já existia no projeto.
- `.dashboard-grid`: organização das informações complementares.
- `.form-grid` / `.field`: agrupamento e alinhamento dos campos.
- `.tabela-wrap`: impede o transbordamento da página ao conter tabelas largas.
- `.botao`, `.botao-limpar`, `.botao-pequeno`: hierarquia das ações.
- `.msg`, `.msg-erro`, `.ok`, `.alerta`, `.falta`: feedback textual acompanhado de cores.

## Acessibilidade e responsividade

O layout usa HTML semântico e controles nativos: cabeçalhos, navegação, conteúdo principal, labels, fieldsets, legendas e tabelas. Os estados de foco têm destaque visível por teclado. A largura das colunas se adapta ao espaço disponível; no celular os formulários passam a uma única coluna e tabelas possuem uma região própria de rolagem. A navegação móvel abre como uma gaveta pela lateral, com fundo escurecido, controle de fechamento e retorno do foco. A preferência de movimento reduzido do sistema é respeitada.

A fonte de formulários em telas estreitas é de 16 px para melhorar a leitura e evitar zoom inesperado em alguns navegadores móveis. Botões e links possuem área clicável ampliada. Não há dependência de serviço externo para a interface.

## Fluxo de uso recomendado

1. Na visão geral, conferem-se os dados da fazenda e os alertas.
2. Em Cadastro, registra-se a safra e seus custos iniciais.
3. Em Produção e Cronograma, acompanha-se o talhão e as etapas.
4. Em Fertilizantes e Pragas/Defensivos, verifica-se estoque e necessidade de compra.
5. Em Custos e Ganho futuro, analisa-se a projeção financeira.
6. Em Maquinário e Fornecedores, administram-se recursos de apoio.

## Limites e próximos passos

Os aprimoramentos de UX são decisões de design com base na estrutura fornecida, e não resultado de teste com produtores rurais. Um teste de usabilidade com usuários reais e tecnologias assistivas é recomendado antes de implantar publicamente. As estimativas agronômicas e financeiras são informadas pelo usuário, não constituem recomendação profissional automática.

## Atualização 3.0 — Contas e propriedades

- Login e cadastro de conta mantêm a paleta verde e possuem formulários responsivos, labels e botão de mostrar/ocultar senha.
- Minhas fazendas apresenta cartões por propriedade, com área cultivada, safras cadastradas e acesso ao painel; formulário lateral no desktop e empilhado em tela estreita.
- O seletor no cabeçalho de todos os módulos mostra qual fazenda está ativa. O link Minhas fazendas permite criar outras propriedades e Sair encerra a sessão.
- Uma propriedade nova começa vazia, e ações destrutivas indicam explicitamente a fazenda em vez de sugerir a exclusão de todo o banco.
- A estrutura foi inspecionada por testes de HTML e fluxos JavaScript em DOM simulado; o navegador real não estava disponível neste ambiente. Recomenda-se conferência visual em Windows/Chrome.


## Refinamento de frontend

- A tela de acesso usa uma apresentação centralizada com linhas de cultivo feitas em CSS, verde natural e botões Entrar e Criar conta. Apenas o formulário escolhido aparece na mesma página, sobre um painel branco; Voltar restaura a apresentação e limpa a senha. Nenhuma biblioteca, imagem externa ou fonte remota foi adicionada.
- O botão de menu no topo recolhe a barra lateral para uma faixa de ícones no desktop. A escolha é mantida no navegador quando o usuário troca de módulo ou recarrega a página.
- Em até 740 px, o mesmo botão abre o menu lateral deslizando da esquerda; fechar pelo botão, pelo fundo ou por Escape devolve o foco ao controle de menu. Enquanto aberto, o conteúdo principal fica inativo para evitar interações acidentais.
- O login continua usando a API de autenticação original. As mudanças são exclusivamente no frontend.
