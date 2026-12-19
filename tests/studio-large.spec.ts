import { expect, test } from '@playwright/test'
import { button, openDesktop } from './desktop'
import { draftOf, payloadOf } from '../src/lib/decision'
import { exampleRun } from '../src/lib/examples'
import { encodeWorkspace, type Workspace } from '../src/lib/workspace'

function largeScenario() {
  const draft = {
    name: 'Cenário grande',
    text: 'Cliente relata cobrança duplicada e pede estorno urgente.',
    files: [],
    prompts: Array.from({ length: 80 }, (_, i) => {
      if (i % 3 === 0)
        return {
          type: 'choice' as const,
          id: 'choice_' + i,
          instructions: 'Qual equipe deve atender o caso ' + i + '?',
          options: [
            { label: 'Financeiro ' + i, description: 'Cobranças e estornos.' },
            { label: 'Suporte ' + i, description: 'Dúvidas de uso.' },
          ],
          levels: ['', '', ''],
          yes: '',
          no: '',
        }
      if (i % 3 === 1)
        return {
          type: 'score' as const,
          id: 'score_' + i,
          instructions: 'Qual a gravidade do caso ' + i + '?',
          options: [
            { label: '', description: '' },
            { label: '', description: '' },
          ],
          levels: ['Baixo', 'Médio', 'Alto'],
          yes: '',
          no: '',
        }
      return draftOf('noul_' + i, { type: 'noul', instructions: 'O caso ' + i + ' é urgente?' })
    }),
  }
  const run = { ...exampleRun(draft), seq: 1, sample: undefined, payload: payloadOf(draft) }
  const state: Workspace = {
    active: 0,
    books: [
      {
        draft,
        decisionModel: 'gemini-decision-2',
        history: [run],
        count: 1,
        conversations: [],
        textTurns: [],
        textDraft: '',
        textModel: 'glm-5.3-flash',
        includeScenario: false,
        chatQuestion: draftOf('pergunta', { type: 'noul', instructions: '' }),
        useHistory: true,
      },
    ],
  }
  return { draft, state }
}

test('cenário grande mantém edição, validação, histórico e menus sob demanda', async ({ page }) => {
  await openDesktop(page)
  const { draft, state } = largeScenario()
  await page.evaluate(
    (document) => localStorage.setItem('test-autosave', document),
    encodeWorkspace(state),
  )
  await page.reload()
  await expect(page.locator('.question')).toHaveCount(80)
  await expect(page.locator('.pane.results .run-meta')).toContainText('Execução 1')
  const shared = page.getByLabel('Entrada compartilhada')
  await expect(shared).toHaveValue(draft.text)

  // Menus fechados não criam conteúdo até a primeira abertura.
  await expect(page.locator('.question .popup button')).toHaveCount(0)
  await expect(page.locator('.pane.results .stale')).toHaveCount(0)

  // Texto compartilhado atualiza o estado "alterado" e o payload reativo.
  await shared.fill('Outro contexto')
  await expect(page.locator('.pane.results .stale')).toContainText(/da execução 1/)
  await shared.fill(draft.text)
  await expect(page.locator('.pane.results .stale')).toHaveCount(0)

  // Editar instrução também invalida o payload memoizado por pergunta.
  const instruction = page.getByLabel('Instrução da pergunta 1', { exact: true })
  const original = await instruction.inputValue()
  await instruction.fill('Pergunta modificada')
  await expect(page.locator('.pane.results .stale')).toContainText(/da execução 1/)
  await instruction.fill(original)
  await expect(page.locator('.pane.results .stale')).toHaveCount(0)

  // Validação reativa por pergunta continua funcionando com o cache.
  await instruction.fill('')
  await button(page, 'Executar').click()
  await expect(page.locator('.error-banner')).toContainText('Pergunta 1')
  await expect(page.locator('.question').first().locator('.error')).toContainText(
    'Escreva a pergunta.',
  )
  await instruction.fill(original)
  await expect(page.locator('.question').first().locator('.error')).toHaveCount(0)
  await expect(page.locator('.error-banner')).toHaveCount(0)

  // Menu de opções renderiza sob demanda e a ação de duplicar funciona.
  await button(page, 'Opções da pergunta 1').click()
  await expect(page.locator('.popup:popover-open')).toBeVisible()
  await button(page, 'Duplicar pergunta').click()
  await expect(page.locator('.question')).toHaveCount(81)
  await expect(page.getByLabel('ID da pergunta 2', { exact: true })).toHaveValue('choice_0_1')

  // Modo JSON abre com o payload memoizado e aplica alterações de volta ao editor.
  await page.getByRole('group', { name: 'Formato de entrada' }).getByText('JSON').click()
  const json = page.getByLabel('Requisição do Google')
  await expect(json).toHaveValue(/"input": "Cliente relata/)
  await json.fill(
    JSON.stringify({
      model: 'gemini-decision-2',
      input: 'Entrada trocada via JSON',
      questions: { unica: { type: 'noul', instructions: 'Única pergunta?' } },
    }),
  )
  // Renomear no modo JSON continua agendando o autosave do workspace.
  await button(page, /Cenários ·/).click()
  await button(page, 'Renomear').click()
  await page.getByLabel('Nome do cenário').fill('Nome via JSON')
  await button(page, 'Salvar').click()
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('test-autosave')))
    .toContain('Nome via JSON')
  await button(page, 'Aplicar no editor').click()
  await expect(shared).toHaveValue('Entrada trocada via JSON')
  await expect(page.locator('.question')).toHaveCount(1)
})
