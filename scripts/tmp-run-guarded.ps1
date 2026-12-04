# Temporary wrapper: pre-set DATABASE_URL/DIRECT_URL to the exact verified test
# values from .env.test so @prisma/client's dotenv autoload cannot inject the
# workspace production URLs. The guard still verifies everything; it allows
# inherited values only when they EQUAL the test configuration.
param(
  [Parameter(Mandatory = $true)][ValidateSet('prepare', 'integration')] [string]$Command,
  [switch]$StressRollback
)
$ErrorActionPreference = 'Stop'

function Get-EnvTestValue([string]$Key) {
  foreach ($line in Get-Content .env.test) {
    if ($line -match "^\s*$Key\s*=\s*(.*)$") {
      $value = $Matches[1].Trim()
      if ($value.StartsWith('"') -and $value.EndsWith('"')) { $value = $value.Substring(1, $value.Length - 2) }
      elseif ($value.StartsWith("'") -and $value.EndsWith("'")) { $value = $value.Substring(1, $value.Length - 2) }
      return $value
    }
  }
  throw "Missing $Key in .env.test"
}

$env:DATABASE_URL = Get-EnvTestValue 'CATALOG_TEST_DATABASE_URL'
$env:DIRECT_URL = Get-EnvTestValue 'CATALOG_TEST_DIRECT_URL'
if ($StressRollback) { $env:CATALOG_STRESS_ROLLBACK = '1' }

npm run "test:catalog:$Command"
exit $LASTEXITCODE
