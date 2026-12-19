<script lang="ts">
  import { type Answer, type Question, decimal, percent, verdict } from '../lib/decision'
  import { t } from '../lib/i18n'
  import Dots from './Dots.svelte'
  let { answer: a, question: q }: { answer: Answer; question: Question } = $props()
  let marked = $state.raw<{ answer: Answer; label: string } | null>(null)
  const highlight = $derived(marked?.answer === a ? marked.label : null)
  const mark = (label: string | null) => {
    marked = label === null ? null : { answer: a, label }
  }
  const options = $derived(
    a.type === 'choice' ? Object.entries(a.probabilities).sort((x, y) => y[1] - x[1]) : [],
  )
  const levelRows = $derived.by(() => {
    if (a.type !== 'score' || q.type !== 'score') return []
    const scores = a
    return q.criteria.map((name, i) => ({ i, name, p: scores.probabilities[String(i)] ?? 0 }))
  })
  const best = $derived(levelRows.reduce((max, entry) => (entry.p > max.p ? entry : max), levelRows[0]))
</script>

{#if a.type === 'choice' && q.type === 'choice'}
  {@const scores = a.probabilities}
  {@const active = highlight !== null && Object.hasOwn(scores, highlight) ? highlight : a.choice}
  <div class="choice-result">
    <div>
      <h3>{a.choice}</h3>
      <div class="bars" class:scroll-bars={options.length > 6}>
        {#each options as [label, p]}
          <button
            class="bar-row"
            class:winner={label === a.choice}
            class:inspecting={active === label}
            onpointerenter={() => mark(label)}
            onpointerleave={() => mark(null)}
            onfocus={() => mark(label)}
            onblur={() => mark(null)}
            onclick={() => mark(label)}
            aria-label={label + ' · ' + percent(p) + ' · ' + t('answer.viewInDots')}
            title={label + ' · ' + percent(p) + (q.criteria[label] ? ' · ' + q.criteria[label] : '')}
          >
            <span class="bar-name">{label}</span>
            <span class="bar-track"><span style:width={p * 100 + '%'}></span></span><strong>
              {percent(p)}
            </strong>
          </button>
        {/each}
      </div>
    </div>
    <div class="matrix" aria-hidden="true" title={active + ' · ' + percent(scores[active])}>
      <Dots probability={scores[active]} />
    </div>
  </div>
{:else if a.type === 'noul'}
  <div class="stat row">
    <h3>{verdict(a)}</h3>
    <strong class="end">{percent(Math.max(a.noul, 1 - a.noul))}</strong>
  </div>
  <div class="noul-distribution">
    <Dots probability={a.noul} strip />
    <div class="row labels">
      <span>{t('answer.yes', { value: percent(a.noul) })}</span><span class="end"
        >{t('answer.no', { value: percent(1 - a.noul) })}</span
      >
    </div>
  </div>
{:else if a.type === 'score' && q.type === 'score'}
  <div class="stat row">
    <h3 title={t('answer.mostLikely')}>{best?.name}</h3>
    <strong class="end" title={t('answer.weightedAverage')}>
      {decimal(a.score)} <em>/ {levelRows.length - 1}</em>
    </strong>
  </div>
  {#if levelRows.length <= 6 && levelRows.every((l) => l.name.length <= 14)}
    <div class="levels">
      {#each levelRows as level}
        <div class="level" title={level.i + ' · ' + level.name + ' · ' + percent(level.p)}>
          <div class="level-shade"><div style:opacity={level.p / Math.max(0.001, best.p)}></div></div>
          <span>{level.i} · {level.name}</span>
          <strong>{percent(level.p)}</strong>
        </div>
      {/each}
    </div>
  {:else}
    <div class="bars" class:scroll-bars={levelRows.length > 5}>
      {#each levelRows as level}
        <div
          class="bar-row scale-row"
          class:winner={level.i === best.i}
          title={level.name + ' · ' + percent(level.p)}
        >
          <span class="bar-name">{level.i} · {level.name}</span>
          <span class="bar-track"><span style:width={level.p * 100 + '%'}></span></span>
          <strong>{percent(level.p)}</strong>
        </div>
      {/each}
    </div>
  {/if}
{:else}
  <p class="hint">
    {a.type === 'refusal' && a.message ? a.message : t('answer.notEvaluated')}
  </p>
{/if}
