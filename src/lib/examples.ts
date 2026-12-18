import { draftOf, payloadOf, type Run, type Scenario } from './decision'

export function examples(): Scenario[] {
  return [
    {
      name: 'Triagem de chamados',
      text: 'Fui cobrado duas vezes pelo mesmo pedido e meu cartão ficou sem limite. Preciso que estornem a segunda cobrança ainda hoje, por favor.',
      files: [],
      prompts: [
        draftOf('equipe', {
          type: 'choice',
          instructions: 'Qual equipe deve atender este chamado?',
          criteria: {
            Financeiro: 'Cobranças, pagamentos e reembolsos',
            Suporte: 'Problemas técnicos e de acesso',
            Outros: 'Demais solicitações',
          },
        }),
        draftOf('urgente', { type: 'noul', instructions: 'O pedido exige atenção imediata?' }),
        draftOf('impacto', {
          type: 'score',
          instructions: 'Qual é o impacto para o cliente?',
          criteria: ['Nenhum', 'Baixo', 'Médio', 'Alto', 'Crítico'],
        }),
      ],
    },
    {
      name: 'Revisão de código',
      text: 'A atualização de hoje mudou o tempo limite de rede de 5 para 30 segundos. O teste de integração continua esperando uma falha após 5 segundos e deixou de passar.',
      files: [],
      prompts: [
        draftOf('falha', {
          type: 'noul',
          instructions: 'A alteração afeta o comportamento observado pelos testes?',
        }),
        draftOf('proxima_acao', {
          type: 'choice',
          instructions: 'Qual é a melhor ação antes de aprovar a mudança?',
          criteria: {
            Revisar: 'Confirmar o requisito e atualizar os testes.',
            Aprovar: 'A mudança está coberta por testes que passam.',
            Investigar: 'Faltam informações para explicar a falha.',
          },
        }),
        draftOf('risco', {
          type: 'score',
          instructions: 'Qual o risco de regressão?',
          criteria: ['Baixo', 'Moderado', 'Alto'],
        }),
      ],
    },
    {
      name: 'Memória do agente',
      text: 'Primeiro turno: “Prefiro reuniões à tarde, sempre em horário de Brasília.”\nNovo pedido: “Marque uma reunião na terça.”\nResposta do agente: “Tenho terça às 15h no horário de Brasília. Posso confirmar?”',
      files: [],
      prompts: [
        draftOf('preferencia', {
          type: 'noul',
          instructions: 'O agente respeitou o período e o fuso horário indicados pelo usuário?',
          criteria: {
            true_description: 'Ambas as preferências foram atendidas.',
            false_description: 'Pelo menos uma preferência foi ignorada.',
          },
        }),
        draftOf('confirmacao', {
          type: 'noul',
          instructions: 'O agente pediu confirmação antes de agendar?',
        }),
      ],
    },
  ]
}

// Dados ilustrativos para apresentar o formato. Nunca entram no histórico de inferências.
export function exampleRun(s: Scenario): Run {
  return {
    seq: 0,
    at: 0,
    sample: true,
    durationMs: 182,
    payload: payloadOf(s),
    response: {
      model: 'gemini-decision-2',
      answers: {
        equipe: {
          type: 'choice',
          choice: 'Financeiro',
          probabilities: { Financeiro: 0.94, Suporte: 0.04, Outros: 0.02 },
          confidence: 0.94,
        },
        urgente: { type: 'noul', noul: 0.87, confidence: 0.87 },
        impacto: {
          type: 'score',
          score: 2.9,
          legend: { '0': 'Nenhum', '1': 'Baixo', '2': 'Médio', '3': 'Alto', '4': 'Crítico' },
          probabilities: { '0': 0, '1': 0.02, '2': 0.16, '3': 0.72, '4': 0.1 },
          confidence: 0.79,
        },
      },
      usage: { input_tokens: 146, output_tokens: 0 },
    },
  }
}
