# Contributing to GridBalance HA

Start with a scenario that another person can reproduce using the public simulator. Include the version, scenario, priority, changed inputs, elapsed time and expected outcome. Use invented values and omit household details.

For Night changes, run `python night/configure.py` and `python tests/night_package.py` in the isolated environment described in docs/night-package.md. Include a regression with expected and observed proposals.

For code changes, run `node --test tests/*.test.cjs` and `python3 tools/release.py`. Open the built HTML offline and check the affected scenario in both languages. Add a test for a new dispatch rule and explain any changes to the comparison results.

Keep the offline model independent of integrations. Do not include production automations, credentials, real histories, copied device firmware or network requests. The release builder uses a fixed file list. Review any new file before adding it there.
