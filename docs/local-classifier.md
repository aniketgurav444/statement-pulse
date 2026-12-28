# Optional local classifier adapter

MoneyUpload does not bundle or download a model. By default the audit view uses deterministic rules and session-only manual overrides. An application embedding MoneyUpload may opt in by supplying a browser-local adapter before the user presses **Check tags with local AI**:

```ts
window.moneyUploadLocalClassifier = {
  async classify(redactedText) {
    // Return a supported Category and optional reason, or null when uncertain.
    // Run inference locally; do not send text to a remote service.
    return null;
  },
};
```

The adapter receives only allowlisted public merchant names, generic categories and rail/gateway tokens. Raw narration, transaction IDs, amounts, references and VPA local parts are not passed to it. Suggestions are review-only: the user must apply one explicitly.

Adapters are responsible for their own implementation and must not persist imported statement data. The clear-cache control removes Cache Storage entries prefixed `moneyupload-local-ai-`, `moneytrace-local-ai-`, and the former `statement-pulse-local-ai-` prefixes only; an adapter that uses other storage must provide its own cleanup. No adapter or model cache is created by the default application.
