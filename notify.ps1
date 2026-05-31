$inputJson = $input | Out-String
try {
    $event = $inputJson | ConvertFrom-Json
    $tool = $event.tool_name
} catch {
    $tool = ""
}

switch -Wildcard ($tool) {
    "Write"   { $petEvent = "tool.write" }
    "Edit"    { $petEvent = "tool.edit" }
    "Bash"    { $petEvent = "tool.bash" }
    "Grep"    { $petEvent = "tool.read" }
    "Read"    { $petEvent = "tool.read" }
    "Glob"    { $petEvent = "tool.read" }
    "Task"    { $petEvent = "tool.task" }
    default   { $petEvent = "tool.other" }
}

$body = "{""type"": ""$petEvent"", ""tool"": ""$tool""}"
Invoke-WebRequest -Uri http://127.0.0.1:9999 -Method POST -Body $body -ContentType "application/json" | Out-Null