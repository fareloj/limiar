<script lang="ts">
  import {
    ArrowDownToLine,
    ArrowUpRight,
    AudioLines,
    Check,
    FileText,
    Image,
    Layers3,
    Play,
    Square,
    Video,
    X,
  } from '@lucide/svelte'
  import { duration, percent, verdict, type Answer, type Question } from '../lib/decision'
  import { matchesExpected, mediaCases, type Expected } from '../lib/multimodal'
  import type { Studio } from '../lib/studio.svelte'
  import Inspector from './Inspector.svelte'

  let { studio }: { studio: Studio } = $props()
  let selection = $state('imagem')
  const test = $derived(mediaCases.find((item) => item.id === selection) ?? mediaCases[0])
  const report = $derived(studio.mediaReports[test.id])
  const source = $derived(
    report && 'output' in report
      ? {
          ...report.output,
          payload: report.payload,
          seq: 0,
          at: 0,
        }
      : undefined,
  )
  const icons = { imagem: Image, audio: AudioLines, video: Video, pdf: FileText, cruzado: Layers3 }
  const titleOf = (expected: Expected, question: Question | undefined) =>
    typeof expected === 'boolean'
      ? expected
        ? 'Sim'
        : 'Não'
      : typeof expected === 'number' && question?.type === 'score'
        ? expected + ' · ' + question.criteria[expected]
        : String(expected)

  function answerText(answer: Answer | undefined, question: Question | undefined): string {
    if (!answer) return 'Aguardando execução'
    if (answer.type === 'noul') return verdict(answer) + ' · ' + percent(answer.noul) + ' em Sim'
    if (answer.type === 'choice')
      return (
        answer.choice +
        (answer.probabilities[answer.choice] !== undefined
          ? ' · ' + percent(answer.probabilities[answer.choice])
          : '')
      )
    if (answer.type === 'score' && question?.type === 'score') {
      const best = Object.entries(answer.probabilities).sort((a, b) => b[1] - a[1])[0]
      if (best) return best[0] + ' · ' + question.criteria[Number(best[0])] + ' · média ' + verdict(answer)
    }
    return verdict(answer)
  }
</script>

<div class="workspace media-workspace">
  <aside class="pane media-list" aria-label="Casos multimodais">
    <div class="row pane-head">
      <h2>Casos de teste</h2>
      <span class="hint end">5 casos</span>
    </div>
    <div class="media-cases">
      {#each mediaCases as item}
        {@const Icon = icons[item.id as keyof typeof icons]}
        {@const result = studio.mediaReports[item.id]}
        {@const hits =
          result && 'output' in result
            ? Object.entries(item.expected).filter(([id, value]) =>
                matchesExpected(result.output.response.answers[id], value),
              ).length
            : undefined}
        <button
          class="media-case"
          aria-pressed={selection === item.id}
          onclick={() => (selection = item.id)}
        >
          <Icon size={19} />
          <span class="case-name">
            <strong>{item.title}</strong><small>{item.files.map((file) => file.label).join(' + ')}</small>
          </span>
          <span class="case-status">
            {#if studio.mediaActive === item.id}Em curso
            {:else if hits !== undefined}{hits}/{Object.keys(item.expected).length}
            {:else if result && 'error' in result}Falhou
            {/if}
          </span>
        </button>
      {/each}
    </div>
    {#if studio.waiting}
      <button class="button suite-button" onclick={() => studio.stop()}>
        <Square size={15} />Parar testes
      </button>
    {:else}
      <button
        class="primary suite-button"
        disabled={studio.busy || studio.checking}
        onclick={() => studio.runMedia(mediaCases)}
      >
        <Play size={16} />Executar os 5 casos
      </button>
    {/if}
    <p class="hint">Cada caso usa uma chamada ao Go.</p>
    {#if studio.waiting}<p class="hint suite-progress" role="status">{studio.progress}</p>{/if}
  </aside>
  <section class="pane media-evaluation" aria-label="Avaliação multimodal">
    <div class="row media-title">
      <div>
        <h2>{test.title}</h2>
        <p class="hint">{test.note}</p>
      </div>
      <button class="button end" disabled={studio.busy} onclick={() => studio.openMediaCase(test)}>
        <ArrowUpRight size={16} />Abrir no editor
      </button>
      <button
        class="primary"
        disabled={studio.busy || studio.checking}
        onclick={() => studio.runMedia([test])}
      >
        <Play size={15} />Executar caso
      </button>
    </div>
    <div class="media-examples" class:multiple={test.files.length > 1}>
      {#each test.files as file (file.name)}
        <figure class="fixture">
          {#if file.mime === 'image/png'}
            <img src={file.url} alt="Triângulo laranja ao centro do quadro." />
          {:else if file.mime === 'audio/wav'}
            <!-- svelte-ignore a11y_media_has_caption (A transcrição está disponível logo abaixo do player.) -->
            <audio
              controls
              src={file.url}
              preload="metadata"
              aria-label="Áudio de teste com o código de acesso"
            ></audio>
            <details class="fixture-transcript">
              <summary>Transcrição</summary>
              <p lang="en">Access code seven two. I repeat, seven two.</p>
            </details>
          {:else if file.mime === 'video/mp4'}
            <video
              controls
              muted
              playsinline
              src={file.url}
              preload="metadata"
              aria-label="Vídeo sem áudio com um quadrado em movimento"
            ></video>
          {:else}
            <div class="fixture-document">
              <FileText size={28} /><span>Laudo de inspeção</span><span class="hint">1 página · PDF</span>
            </div>
          {/if}
          <figcaption class="row">
            <span>{file.name}</span>
            <a class="plain end" href={file.url} download={file.name} aria-label={'Baixar ' + file.name}>
              <ArrowDownToLine size={16} />Baixar
            </a>
          </figcaption>
        </figure>
      {/each}
    </div>
    {#if report && 'error' in report}<p class="error" role="alert">{report.error}</p>{/if}
    <div class="row fixture-results-title">
      <h3>Verificação</h3>
      {#if source}<span class="hint end">{duration(source.durationMs)}</span>{/if}
    </div>
    <div class="fixture-checks">
      {#each Object.entries(test.expected) as [id, expected]}
        {@const question = test.questions[id] as Question}
        {@const answer = source?.response.answers[id]}
        {@const match = matchesExpected(answer, expected)}
        <div class="fixture-check">
          <strong>{question.instructions}</strong>
          <span class="hint">Esperado · {titleOf(expected, question)}</span>
          <div class="row fixture-verdict">
            <span>{answerText(answer, question)}</span>
            {#if answer}
              <span class:success={match} class:danger={!match} class="row end">
                {#if match}<Check size={16} />Confere{:else}<X size={16} />Divergiu{/if}
              </span>
            {/if}
          </div>
        </div>
      {/each}
    </div>
    {#if source}
      <details class="game-json fixture-json">
        <summary>Inspecionar execução</summary><Inspector run={source} />
      </details>
    {/if}
  </section>
</div>
