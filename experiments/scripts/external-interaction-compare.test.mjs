import assert from 'node:assert/strict'
import test from 'node:test'

import {
  renderExternalInteractionCompareSummary,
  summarizeExternalInteractionCompare
} from './run-external-interaction-compare.mjs'

test('summarizeExternalInteractionCompare reports first divergence when probe fails', () => {
  const summary = summarizeExternalInteractionCompare([
    {
      label: 'control',
      interactionProfile: 'none',
      status: 'ok',
      challengeIndicators: [],
      finalUrl: 'https://example.com/control',
      interactionSummary: {
        profile: 'none',
        stepCount: 0,
        okCount: 0,
        failedStepIds: []
      }
    },
    {
      label: 'probe',
      interactionProfile: 'context-probes-v1',
      status: 'ok',
      challengeIndicators: ['cloudflare'],
      finalUrl: 'https://example.com/probe',
      interactionSummary: {
        profile: 'context-probes-v1',
        stepCount: 2,
        okCount: 1,
        failedStepIds: ['popup-probe']
      }
    }
  ])

  assert.equal(summary.variantCount, 2)
  assert.equal(summary.firstDivergence?.label, 'probe')
  assert.equal(summary.variants[1].interactionSummary.failedStepIds[0], 'popup-probe')
})

test('renderExternalInteractionCompareSummary emits a compact variant table', () => {
  const markdown = renderExternalInteractionCompareSummary({
    runId: 'run-1',
    runFamily: 'family-1',
    target: {
      id: 'approved-target',
      label: 'Approved target',
      vendor: 'cloudflare',
      url: 'https://example.com'
    },
    summary: {
      variantCount: 2,
      firstDivergence: {
        label: 'probe',
        profile: 'context-probes-v1'
      },
      variants: [
        {
          label: 'control',
          interactionProfile: 'none',
          status: 'ok',
          challengeIndicators: [],
          finalUrl: 'https://example.com/control',
          interactionSummary: {
            okCount: 0,
            stepCount: 0,
            failedStepIds: []
          }
        },
        {
          label: 'probe',
          interactionProfile: 'context-probes-v1',
          status: 'ok',
          challengeIndicators: ['cloudflare'],
          finalUrl: 'https://example.com/probe',
          interactionSummary: {
            okCount: 1,
            stepCount: 2,
            failedStepIds: ['popup-probe']
          }
        }
      ]
    }
  })

  assert.match(markdown, /External Interaction Compare/)
  assert.match(markdown, /approved-target/)
  assert.match(markdown, /context-probes-v1/)
  assert.match(markdown, /popup-probe/)
})
