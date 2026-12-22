# Framework de testes: Jest com mocks obrigatórios

**Contexto:** antes da auditoria não havia nenhum teste automatizado no backend.

**Decisão:** Jest com `testEnvironment: node`, CommonJS (sem Babel). 67 testes em 5 suítes:
- `tests/pure.test.js` — funções puras (parsear, normalizar, datas, formatar) + críticas com mock de Supabase (verificar duplicatas do extrato, contagem de estoque)
- `tests/estoque.test.js` — `processarContagemEstoque` com mock de Supabase
- `tests/faculdade.test.js` — `processarEventoFaculdadeUnico`, `processarEventoFaculdadeIntervalo`, plano de ensino, `datasNoIntervalo`
- `tests/extrato.test.js` — `verificarDuplicatasExtrato`
- `tests/psh.test.js` — venda/transferência/preço/despesa pelo chat, consulta de resultado, estoque negativo

**Regras:**
- Nenhum teste pode chamar a API da OpenAI ou Evolution API de verdade (custo e efeito colateral).
- Nenhum teste pode escrever no Supabase de verdade.
- `npm test` deve passar antes de qualquer commit.

**Por quê:** `verificarDuplicatasExtrato` é lógica crítica — bug aqui gera dado financeiro duplicado silenciosamente. Refatorações estruturais (P6, P7, P8) só foram seguras porque a suíte validou antes e depois (34 testes à época; 67 hoje).

**Referências:** `package.json` (`"test": "jest"`), `jest.config.js`, `tests/`
