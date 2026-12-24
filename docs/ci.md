# CI Tips

This project includes example GitHub Actions workflows under `.github/workflows/`.

## Tests

`npm test` needs no secrets. Every API it calls is a local stand-in or a mock; live Docker and Hostinger tests are skipped unless you configure those services.

## Coverage

Coverage is run with `c8` and uploaded as an artifact (`coverage/lcov.info`). You can integrate this with coverage services or download it from the Actions run.

## Debugging HTTP

To debug HTTP requests/responses in generated servers or the local generator, set:

```
DEBUG_HTTP=1
```

This prints outbound request headers (with auth redacted) and response status lines.

