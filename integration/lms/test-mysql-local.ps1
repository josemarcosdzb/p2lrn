# Run P2LRN's disposable MySQL/MariaDB integration tests on Windows only.
# Set P2LRN_TEST_MYSQL_URL (localhost, ssl=true and sslCa=<PEM path>) and
# P2LRN_TEST_MARIADB_URL before invoking this script. It does not create containers.
$ErrorActionPreference = 'Stop'
foreach ($engine in @('mysql', 'mariadb')) {
    $name = 'P2LRN_TEST_' + $engine.ToUpperInvariant() + '_URL'
    $raw = [Environment]::GetEnvironmentVariable($name, 'Process')
    $uri = $null
    if ([string]::IsNullOrWhiteSpace($raw) -or
        -not [Uri]::TryCreate($raw, [UriKind]::Absolute, [ref]$uri) -or
        $uri.Scheme -cne $engine -or
        $uri.Host -notin @('localhost', '127.0.0.1') -or
        $uri.AbsolutePath -notmatch '^/p2lrn_(test|qa)(_[a-z0-9]+)?$' -or
        -not $uri.UserInfo.Contains(':')) { throw "$name must point to a disposable local database." }
    if ($engine -eq 'mysql') {
        $params = @{}
        foreach ($part in $uri.Query.TrimStart('?').Split('&')) {
            if (!$part) { continue }
            $pair = $part.Split('=', 2)
            if ($pair.Count -ne 2 -or $params.ContainsKey($pair[0])) { throw 'Invalid MySQL TLS query parameters.' }
            $params[$pair[0]] = [Uri]::UnescapeDataString($pair[1])
        }
        if ($uri.Host -ne 'localhost' -or $params['ssl'] -cne 'true' -or
            !$params['sslCa'] -or ![IO.File]::Exists($params['sslCa'])) {
            throw 'MySQL requires localhost and a readable CA with ssl=true.'
        }
    }
}
$previousOptIn = $env:P2LRN_TEST_LTI_ASYNC_ENABLE
$previousEngine = $env:P2LRN_TEST_LTI_ASYNC_ENGINE
try {
    & node --test (Join-Path $PSScriptRoot 'lti-mysql-live.test.mjs')
    if ($LASTEXITCODE -ne 0) { throw 'MySQL/MariaDB persistence tests failed.' }
    $env:P2LRN_TEST_LTI_ASYNC_ENABLE = 'YES'
    foreach ($engine in @('mysql', 'mariadb')) {
        $env:P2LRN_TEST_LTI_ASYNC_ENGINE = $engine
        & node --test (Join-Path $PSScriptRoot 'lti-async-sql-live.test.mjs')
        if ($LASTEXITCODE -ne 0) { throw "Asynchronous $engine tests failed." }
    }
} finally {
    $env:P2LRN_TEST_LTI_ASYNC_ENABLE = $previousOptIn
    $env:P2LRN_TEST_LTI_ASYNC_ENGINE = $previousEngine
}
