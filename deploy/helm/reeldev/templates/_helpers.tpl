{{- define "reeldev.name" -}}reeldev{{- end -}}
{{- define "reeldev.labels" -}}
app.kubernetes.io/name: reeldev
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end -}}
{{- define "reeldev.selectorLabels" -}}
app.kubernetes.io/name: reeldev
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}
