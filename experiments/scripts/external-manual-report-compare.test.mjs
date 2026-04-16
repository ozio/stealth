import assert from 'node:assert/strict'
import test from 'node:test'

import {
  renderManualReportCompareSummary,
  summarizeManualReportCompare
} from './run-external-manual-report-compare.mjs'

test('summarizeManualReportCompare highlights persona mismatches', () => {
  const summary = summarizeManualReportCompare({
    manualReport: {
      payload: {
        browser: {
          href: 'https://challenge.oyaebu.ru/post-clearance-probes-v1',
          title: 'challenge.oyaebu.ru post-clearance probes',
          heading: 'Post-Clearance Probes v1',
          webdriver: false,
          userAgent: 'Manual-UA',
          languages: ['ru', 'en-US', 'en'],
          uaData: {
            architecture: 'arm',
            platform: 'macOS',
            platformVersion: '26.4.1',
            brands: [{ brand: 'Chromium', version: '147' }],
            fullVersionList: [{ brand: 'Chromium', version: '147.0.7727.56' }]
          }
        }
      }
    },
    automationResult: {
      id: 'oyaebu-lab-post-clearance-probes',
      finalUrl: 'https://lab.oyaebu.ru/post-clearance-probes-v1',
      title: 'lab.oyaebu.ru post-clearance probes',
      heading: 'Post-Clearance Probes v1',
      interactionResults: [
        {
          status: 'ok',
          snapshot: {
            webdriver: false,
            userAgent: 'Automation-UA',
            languages: ['en-US', 'en'],
            uaData: {
              architecture: 'x86',
              platform: 'Mac OS X',
              platformVersion: '10_15_7',
              brands: [{ brand: 'Google Chrome', version: '147' }],
              fullVersionList: [{ brand: 'Google Chrome', version: '147.0.7727.15' }]
            }
          }
        }
      ]
    }
  })

  assert.ok(summary.mismatchCount >= 1)
  assert.ok(summary.mismatchLabels.includes('navigator.languages'))
  assert.ok(summary.mismatchLabels.includes('uaData.architecture'))
  assert.ok(summary.personaMismatchCount >= 1)
  assert.ok(summary.personaMismatchLabels.includes('navigator.languages'))
  assert.ok(!summary.personaMismatchLabels.includes('page.href'))
})

test('renderManualReportCompareSummary emits a comparison table', () => {
  const markdown = renderManualReportCompareSummary({
    runId: 'run-1',
    runFamily: 'family-1',
    manualReport: {
      id: 'manual-1'
    },
    automationResult: {
      id: 'automation-1'
    },
    summary: {
      mismatchCount: 2,
      mismatchLabels: ['navigator.languages', 'uaData.architecture'],
      personaMismatchCount: 2,
      personaMismatchLabels: ['navigator.languages', 'uaData.architecture'],
      comparisons: [
        {
          label: 'navigator.languages',
          match: false,
          manual: ['ru', 'en-US', 'en'],
          automation: ['en-US', 'en']
        }
      ]
    }
  })

  assert.match(markdown, /External Manual Report Compare/)
  assert.match(markdown, /manual-1/)
  assert.match(markdown, /automation-1/)
  assert.match(markdown, /navigator.languages/)
  assert.match(markdown, /Persona mismatch count/)
})
