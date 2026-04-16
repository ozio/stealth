function renderChallengeHtml({ title, heading, paragraphs }) {
  const bodyParagraphs = paragraphs.map(text => `          <p>${text}</p>`).join('\n')
  return `<!doctype html>
      <html>
        <head><title>${title}</title></head>
        <body>
          <h1>${heading}</h1>
${bodyParagraphs}
        </body>
      </html>`
}

function createChallengeFixture({
  vendor,
  locale,
  pageClass,
  title,
  heading,
  paragraphs,
  expectedIndicators,
  intent,
  replayPolicy = 'exact',
  corpusRole = 'positive'
}) {
  const snapshotBody = paragraphs.join(' ')
  return {
    id: `${vendor}.${locale}.${pageClass}`,
    vendor,
    locale,
    class: pageClass,
    corpusRole,
    expectedIndicators: [...expectedIndicators],
    intent,
    replayPolicy,
    snapshot: {
      title,
      heading,
      bodyText: snapshotBody
    },
    html: renderChallengeHtml({
      title,
      heading,
      paragraphs
    })
  }
}

export const cloudflareEnglishChallengeFixture = createChallengeFixture({
  vendor: 'cloudflare',
  locale: 'en',
  pageClass: 'interstitial',
  corpusRole: 'positive',
  expectedIndicators: ['captcha', 'cloudflare'],
  intent: 'english_cloudflare_interstitial_with_captcha_overlap',
  title: 'Just a moment...',
  heading: 'Verify you are human',
  paragraphs: ['Cloudflare challenge page.', 'Enable JavaScript and cookies to continue.']
})

export const cloudflareAttentionRequiredFixture = createChallengeFixture({
  vendor: 'cloudflare',
  locale: 'en',
  pageClass: 'attention',
  corpusRole: 'positive',
  expectedIndicators: ['cloudflare'],
  intent: 'alternate_english_cloudflare_copy',
  title: 'Attention Required!',
  heading: 'Attention Required!',
  paragraphs: ['Cloudflare needs to review the security of your connection before proceeding.']
})

export const cloudflareRussianChallengeFixture = createChallengeFixture({
  vendor: 'cloudflare',
  locale: 'ru',
  pageClass: 'interstitial',
  corpusRole: 'positive',
  expectedIndicators: ['cloudflare'],
  intent: 'localized_cloudflare_interstitial',
  title: 'Один момент…',
  heading: 'challenge.oyaebu.ru',
  paragraphs: [
    'Выполнение проверки безопасности.',
    'Эта страница отображается, пока веб-сайт проверяет, что вы не бот.'
  ]
})

export const datadomeChallengeFixture = createChallengeFixture({
  vendor: 'datadome',
  locale: 'en',
  pageClass: 'interstitial',
  corpusRole: 'positive',
  expectedIndicators: ['datadome'],
  intent: 'english_vendor_specific_datadome_page',
  title: 'DataDome protection',
  heading: 'Please enable JS and disable any ad blocker',
  paragraphs: [
    'DataDome protection page.',
    'Please enable JavaScript and disable any ad blocker to proceed.'
  ]
})

export const datadomeFrenchChallengeFixture = createChallengeFixture({
  vendor: 'datadome',
  locale: 'fr',
  pageClass: 'interstitial',
  corpusRole: 'positive',
  expectedIndicators: ['datadome'],
  intent: 'localized_vendor_specific_datadome_page',
  title: 'Protection DataDome',
  heading: 'Veuillez activer JavaScript et desactiver votre bloqueur de publicites',
  paragraphs: [
    'Page de protection DataDome.',
    'Veuillez activer JavaScript et desactiver votre bloqueur de publicites pour continuer.'
  ]
})

export const datadomeOverlapChallengeFixture = createChallengeFixture({
  vendor: 'datadome',
  locale: 'en',
  pageClass: 'overlap',
  corpusRole: 'positive',
  expectedIndicators: ['datadome'],
  intent: 'vendor_specific_page_with_allowed_generic_block_overlap',
  replayPolicy: 'superset',
  title: 'Access denied | DataDome',
  heading: 'DataDome protection',
  paragraphs: [
    'Your request has been temporarily blocked by DataDome.',
    'Please contact the site owner if this issue persists.'
  ]
})

export const blockedChallengeFixture = createChallengeFixture({
  vendor: 'generic',
  locale: 'en',
  pageClass: 'blocked',
  corpusRole: 'positive',
  expectedIndicators: ['blocked'],
  intent: 'generic_block_page_without_vendor_copy',
  title: 'Access denied',
  heading: 'Access denied',
  paragraphs: [
    'Your request has been temporarily blocked.',
    'Contact the site owner if this persists.'
  ]
})

export const cloudflareBenignBrandFixture = createChallengeFixture({
  vendor: 'cloudflare',
  locale: 'en',
  pageClass: 'benign',
  corpusRole: 'negative',
  expectedIndicators: [],
  intent: 'benign_cloudflare_brand_mention_without_challenge',
  title: 'Cloudflare-hosted stand',
  heading: 'Welcome',
  paragraphs: [
    'Cloudflare-hosted stand for owned route validation.',
    'No challenge is active on this page.'
  ]
})

export const datadomeDocsFixture = createChallengeFixture({
  vendor: 'datadome',
  locale: 'en',
  pageClass: 'docs',
  corpusRole: 'negative',
  expectedIndicators: [],
  intent: 'benign_datadome_documentation_mention',
  title: 'DataDome integration guide',
  heading: 'Integration docs',
  paragraphs: [
    'This guide explains how to integrate the DataDome SDK.',
    'Use these docs for deployment planning only.'
  ]
})

export const challengeFixtures = [
  cloudflareEnglishChallengeFixture,
  cloudflareAttentionRequiredFixture,
  cloudflareRussianChallengeFixture,
  cloudflareBenignBrandFixture,
  datadomeChallengeFixture,
  datadomeFrenchChallengeFixture,
  datadomeOverlapChallengeFixture,
  datadomeDocsFixture,
  blockedChallengeFixture
]

export function listChallengeFixtureIds() {
  return challengeFixtures.map(fixture => fixture.id)
}

export function summarizeChallengeFixtureCorpus(fixtures = challengeFixtures) {
  const byVendor = new Map()
  const byLocale = new Map()
  const byClass = new Map()
  const byIntent = new Map()
  const byIndicator = new Map()
  const byPolicy = new Map()
  const byRole = new Map()

  for (const fixture of fixtures) {
    byVendor.set(fixture.vendor, (byVendor.get(fixture.vendor) ?? 0) + 1)
    byLocale.set(fixture.locale, (byLocale.get(fixture.locale) ?? 0) + 1)
    byClass.set(fixture.class, (byClass.get(fixture.class) ?? 0) + 1)
    byIntent.set(fixture.intent, (byIntent.get(fixture.intent) ?? 0) + 1)
    byPolicy.set(fixture.replayPolicy, (byPolicy.get(fixture.replayPolicy) ?? 0) + 1)
    byRole.set(fixture.corpusRole, (byRole.get(fixture.corpusRole) ?? 0) + 1)
    for (const indicator of fixture.expectedIndicators) {
      byIndicator.set(indicator, (byIndicator.get(indicator) ?? 0) + 1)
    }
  }

  return {
    fixtureCount: fixtures.length,
    vendorCount: byVendor.size,
    localeCount: byLocale.size,
    classCount: byClass.size,
    intentCount: byIntent.size,
    indicatorCount: byIndicator.size,
    policyCount: byPolicy.size,
    roleCount: byRole.size,
    rows: fixtures
      .map(fixture => ({
        id: fixture.id,
        vendor: fixture.vendor,
        locale: fixture.locale,
        class: fixture.class,
        corpusRole: fixture.corpusRole,
        title: fixture.snapshot.title,
        expectedIndicators: fixture.expectedIndicators.join(', '),
        intent: fixture.intent,
        replayPolicy: fixture.replayPolicy
      }))
      .sort((left, right) => left.id.localeCompare(right.id)),
    vendors: [...byVendor.entries()]
      .map(([vendor, count]) => ({ vendor, count }))
      .sort((left, right) => left.vendor.localeCompare(right.vendor)),
    locales: [...byLocale.entries()]
      .map(([locale, count]) => ({ locale, count }))
      .sort((left, right) => left.locale.localeCompare(right.locale)),
    classes: [...byClass.entries()]
      .map(([fixtureClass, count]) => ({ class: fixtureClass, count }))
      .sort((left, right) => left.class.localeCompare(right.class)),
    intents: [...byIntent.entries()]
      .map(([intent, count]) => ({ intent, count }))
      .sort((left, right) => left.intent.localeCompare(right.intent)),
    indicators: [...byIndicator.entries()]
      .map(([indicator, count]) => ({ indicator, count }))
      .sort((left, right) => left.indicator.localeCompare(right.indicator)),
    policies: [...byPolicy.entries()]
      .map(([policy, count]) => ({ policy, count }))
      .sort((left, right) => left.policy.localeCompare(right.policy)),
    roles: [...byRole.entries()]
      .map(([role, count]) => ({ role, count }))
      .sort((left, right) => left.role.localeCompare(right.role))
  }
}

export function renderChallengeFixtureCorpusSummary(summary) {
  const escapeCell = value => String(value).replace(/\|/g, '\\|')
  const lines = [
    '# External Challenge Fixture Corpus',
    '',
    `- Fixtures: \`${summary.fixtureCount}\``,
    `- Vendors: \`${summary.vendorCount}\``,
    `- Locales: \`${summary.localeCount}\``,
    `- Classes: \`${summary.classCount}\``,
    `- Intents: \`${summary.intentCount}\``,
    `- Indicators: \`${summary.indicatorCount}\``,
    `- Replay policies: \`${summary.policyCount}\``,
    `- Corpus roles: \`${summary.roleCount}\``,
    ''
  ]

  lines.push('| ID | Role | Vendor | Locale | Class | Indicators | Replay | Intent | Title |')
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |')
  for (const row of summary.rows) {
    lines.push(
      `| ${escapeCell(row.id)} | ${escapeCell(row.corpusRole)} | ${escapeCell(row.vendor)} | ${escapeCell(row.locale)} | ${escapeCell(row.class)} | ${escapeCell(row.expectedIndicators)} | ${escapeCell(row.replayPolicy)} | ${escapeCell(row.intent)} | ${escapeCell(row.title)} |`
    )
  }
  lines.push('')

  lines.push('| Dimension | Values |')
  lines.push('| --- | --- |')
  lines.push(
    `| vendor | ${summary.vendors.map(entry => `${entry.vendor} (${entry.count})`).join(', ')} |`
  )
  lines.push(
    `| locale | ${summary.locales.map(entry => `${entry.locale} (${entry.count})`).join(', ')} |`
  )
  lines.push(
    `| class | ${summary.classes.map(entry => `${entry.class} (${entry.count})`).join(', ')} |`
  )
  lines.push(
    `| indicator | ${summary.indicators.map(entry => `${entry.indicator} (${entry.count})`).join(', ')} |`
  )
  lines.push(
    `| replay-policy | ${summary.policies.map(entry => `${entry.policy} (${entry.count})`).join(', ')} |`
  )
  lines.push(
    `| role | ${summary.roles.map(entry => `${entry.role} (${entry.count})`).join(', ')} |`
  )
  lines.push('')

  return `${lines.join('\n')}\n`
}
