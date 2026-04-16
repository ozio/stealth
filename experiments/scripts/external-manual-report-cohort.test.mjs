import assert from 'node:assert/strict'
import test from 'node:test'

import {
  renderManualReportCohortSummary,
  summarizeManualReportCohort
} from './run-external-manual-report-cohort.mjs'

test('summarizeManualReportCohort captures cohort variance and automation matches', () => {
  const summary = summarizeManualReportCohort({
    manualReports: [
      {
        id: 'manual-android',
        createdAt: '2026-04-16T00:00:00.000Z',
        hostname: 'challenge.oyaebu.ru',
        routeId: 'post-clearance-probes-v1',
        payload: {
          browser: {
            userAgent:
              'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Mobile Safari/537.36',
            languages: ['en', 'ru'],
            uaData: {
              mobile: true,
              architecture: '',
              platform: 'Android',
              platformVersion: '16.0.0',
              brands: [
                { brand: 'Chromium', version: '146' },
                { brand: 'Google Chrome', version: '146' }
              ],
              fullVersionList: [
                { brand: 'Chromium', version: '146.0.7680.178' },
                { brand: 'Google Chrome', version: '146.0.7680.178' }
              ]
            }
          }
        }
      },
      {
        id: 'manual-arc',
        createdAt: '2026-04-16T00:01:00.000Z',
        hostname: 'challenge.oyaebu.ru',
        routeId: 'post-clearance-probes-v1',
        payload: {
          browser: {
            href: 'https://challenge.oyaebu.ru/post-clearance-probes-v1',
            title: 'challenge.oyaebu.ru post-clearance probes',
            heading: 'Post-Clearance Probes v1',
            webdriver: false,
            userAgent:
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36',
            languages: ['ru', 'en-US', 'en'],
            uaData: {
              mobile: false,
              architecture: 'arm',
              platform: 'macOS',
              platformVersion: '26.4.1',
              brands: [
                { brand: 'Chromium', version: '147' },
                { brand: 'Not.A/Brand', version: '8' }
              ],
              fullVersionList: [
                { brand: 'Chromium', version: '147.0.7727.56' },
                { brand: 'Not.A/Brand', version: '8.0.0.0' }
              ]
            }
          }
        }
      }
    ],
    automationResult: {
      id: 'oyaebu-challenge-post-clearance-probes',
      finalUrl: 'https://challenge.oyaebu.ru/post-clearance-probes-v1',
      title: 'challenge.oyaebu.ru post-clearance probes',
      heading: 'Post-Clearance Probes v1',
      interactionResults: [
        {
          status: 'ok',
          snapshot: {
            webdriver: false,
            userAgent:
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36',
            languages: ['ru', 'en-US', 'en'],
            uaData: {
              mobile: false,
              architecture: 'arm',
              platform: 'macOS',
              platformVersion: '26.4.1',
              brands: [
                { brand: 'Chromium', version: '147' },
                { brand: 'Not.A/Brand', version: '8' }
              ],
              fullVersionList: [
                { brand: 'Chromium', version: '147.0.7727.56' },
                { brand: 'Not.A/Brand', version: '8.0.0.0' }
              ]
            }
          }
        }
      ]
    }
  })

  assert.equal(summary.reportCount, 2)
  assert.ok(summary.browserFamilies.includes('chrome-android'))
  assert.ok(summary.browserFamilies.includes('chromium'))
  assert.ok(
    summary.fieldSummaries.find(field => field.label === 'navigator.languages')
      ?.distinctValueCount >= 2
  )
  assert.equal(summary.zeroPersonaMismatchReportIds.length, 1)
  assert.equal(summary.zeroPersonaMismatchReportIds[0], 'manual-arc')
})

test('renderManualReportCohortSummary emits cohort tables', () => {
  const markdown = renderManualReportCohortSummary({
    runId: 'run-1',
    runFamily: 'family-1',
    manualReports: [
      {
        id: 'manual-android',
        browserFamily: 'chrome-android',
        userAgent: 'Android-UA',
        languages: ['en', 'ru']
      }
    ],
    automationResult: {
      id: 'oyaebu-challenge-post-clearance-probes'
    },
    summary: {
      reportCount: 1,
      browserFamilies: ['chrome-android'],
      zeroPersonaMismatchReportIds: [],
      fieldSummaries: [
        {
          label: 'navigator.languages',
          distinctValueCount: 1,
          automationMatch: false
        }
      ],
      pairwiseComparisons: [
        {
          reportId: 'manual-android',
          personaMismatchLabels: ['navigator.userAgent'],
          personaMismatchCount: 1
        }
      ]
    }
  })

  assert.match(markdown, /External Manual Report Cohort/)
  assert.match(markdown, /chrome-android/)
  assert.match(markdown, /Automation target/)
  assert.match(markdown, /navigator.languages/)
  assert.match(markdown, /manual-android/)
})
