#!/usr/bin/env bash
# Changelog generation for scripts/release.sh.
#
# Sourced, not executed, so the functions can be exercised directly by
# scripts/test-changelog.sh without running a real release.
#
# Callers must provide: VERSION, print_status, print_warning.
#
# Collects commits since the last tag and turns them into a markdown changelog
# section. When CHANGELOG_AI_PROVIDER is configured the section is written by an
# AI model; otherwise (or on any failure) it falls back to a grouped commit list.
# For the opencode provider, a failed Go call first retries on Go's own free
# models over the same API (see generate_with_go_free_models), then on OpenCode
# Zen's free models through the opencode CLI (see generate_with_free_models).
#
# Also reads and writes the changelog file itself: changelog_latest_release_body
# feeds the GitHub Release body (.github/workflows/release.yml) and
# changelog_insert_release adds a new Release section to a file.
#
# Finally it translates a finished English section into every other app
# language (ADR 0034), one changelog file per language. A translation that
# cannot be produced fails the release before anything is written: there is no
# English-only release.

# Prints the "<Name> Plugin: " bullets of one kind, sorted by Plugin name.
# Records are "name<TAB>bullet"; -s keeps equal names in commit order and the
# C locale makes the order independent of the machine's collation.
changelog_sorted_plugin_bullets() {
    [ -n "$1" ] || return 0
    printf '%s' "$1" | LC_ALL=C sort -s -t $'\t' -k1,1 | cut -f2-
}

# Prints one "### Kind" block: Maibuk bullets first, then Plugin bullets. No
# trailing blank line; the caller puts one between kinds.
changelog_fallback_section() {
    local maibuk="$1" plugins="$2" kind="$3" out
    [ -n "$maibuk$plugins" ] || return 0
    out="### $kind"$'\n'"$maibuk"
    if [ -n "$plugins" ]; then
        out+="$(changelog_sorted_plugin_bullets "$plugins")"$'\n'
    fi
    printf '%s' "$out"
}

# Group raw commits by Conventional Commit prefix. Used as the no-AI fallback
# output. A commit scoped to one or more Built-in Plugins yields one
# "<Name> Plugin: <subject>" bullet per Plugin: the squash-merge title is the
# only authoritative link between a commit and a Plugin.
generate_fallback_changelog() {
    local range="$1"
    local added="" changed="" fixed="" other=""
    local plugin_added="" plugin_changed="" plugin_fixed="" plugin_other=""
    local line type subject name names section out=""

    while IFS= read -r line; do
        [ -z "$line" ] && continue
        # Strip an optional "type(scope): " or "type: " prefix.
        if [[ "$line" =~ ^([a-z]+)(\([^\)]*\))?!?:\ (.*)$ ]]; then
            type="${BASH_REMATCH[1]}"
            subject="${BASH_REMATCH[3]}"
        else
            type="other"
            subject="$line"
        fi
        # Scope, never the files touched, decides the Plugin. A comma list
        # names several Plugins; keep one record per name, with the name as a
        # sort key that is stripped from the bullet on output.
        names="$(changelog_subject_plugins "$line")"
        if [ -n "$names" ]; then
            while IFS= read -r name; do
                [ -z "$name" ] && continue
                case "$type" in
                    feat)            plugin_added+="$name"$'\t'"- ${name} Plugin: ${subject}"$'\n' ;;
                    fix)             plugin_fixed+="$name"$'\t'"- ${name} Plugin: ${subject}"$'\n' ;;
                    perf|refactor)   plugin_changed+="$name"$'\t'"- ${name} Plugin: ${subject}"$'\n' ;;
                    chore|docs|test|build|ci|style) ;; # noise, skip
                    *)               plugin_other+="$name"$'\t'"- ${name} Plugin: ${subject}"$'\n' ;;
                esac
            done <<< "$names"
        else
            case "$type" in
                feat)            added+="- ${subject}"$'\n' ;;
                fix)             fixed+="- ${subject}"$'\n' ;;
                perf|refactor)   changed+="- ${subject}"$'\n' ;;
                chore|docs|test|build|ci|style) ;; # noise, skip
                *)               other+="- ${subject}"$'\n' ;;
            esac
        fi
    done < <(git log --no-merges --pretty=tformat:'%s' "$range")

    section="$(changelog_fallback_section "$added" "$plugin_added" Added)"
    [ -n "$section" ] && out+="$section"$'\n\n'
    section="$(changelog_fallback_section "$changed" "$plugin_changed" Changed)"
    [ -n "$section" ] && out+="$section"$'\n\n'
    section="$(changelog_fallback_section "$fixed" "$plugin_fixed" Fixed)"
    [ -n "$section" ] && out+="$section"$'\n\n'
    section="$(changelog_fallback_section "$other" "$plugin_other" Other)"
    [ -n "$section" ] && out+="$section"$'\n\n'
    [ -z "$out" ] && out="### Changed"$'\n'"- Maintenance release."$'\n'

    printf '%s' "$out"
}

# --- Built-in Plugin tagging ------------------------------------------------
#
# A commit belongs to a Built-in Plugin only through its Conventional Commit
# scope, never through the files it touches. The scope is the Plugin id without
# the "maibuk-" prefix. Ids come from builtins.json and names from each manifest,
# so a manifest name that differs from its id (MCP Server for maibuk-mcp) is the
# one readers see. Reading both at run time means adding a Plugin needs no edit
# here.
CHANGELOG_PLUGINS_DIR="${CHANGELOG_PLUGINS_DIR:-plugins}"

# Prints "scope<TAB>Name" per Built-in Plugin, in builtins.json order. A missing
# dir or manifest is not fatal: changelog generation must keep working before
# the Plugin fixtures exist (tests run from a throwaway cwd without plugins/).
changelog_plugin_names() {
    local dir="${1:-$CHANGELOG_PLUGINS_DIR}"
    [ -f "$dir/builtins.json" ] || return 0
    node -e '
        const fs = require("fs");
        const dir = process.argv[1];
        const ids = JSON.parse(fs.readFileSync(dir + "/builtins.json", "utf8")).plugins || [];
        for (const id of ids) {
            const scope = id.startsWith("maibuk-") ? id.slice(7) : id;
            let name = scope;
            try {
                name = JSON.parse(fs.readFileSync(dir + "/" + id + "/manifest.json", "utf8")).name || scope;
            } catch {}
            process.stdout.write(scope + "\t" + name + "\n");
        }
    ' "$dir"
}

# The Built-in Plugin names as one comma-separated list for the prompts, in
# builtins.json order. Read at run time so a new Plugin needs no edit here; a
# missing plugins dir yields "none", so the sentence still reads.
changelog_plugin_name_list() {
    local names
    names="$(changelog_plugin_names | awk -F '\t' 'NF >= 2 { printf "%s%s", (n++ ? ", " : ""), $2 }')"
    printf '%s\n' "${names:-none}"
}

# Prints the Plugin Name for every Built-in Plugin scope in a Conventional
# Commit SUBJECT, one per line, in scope order. The "plugins" scope names the
# Plugin system rather than a Built-in Plugin, so it stays untagged.
changelog_subject_plugins() {
    local subject="$1" scopes scope name names
    [[ "$subject" =~ ^[a-z]+(\(([^\)]*)\))?!?:\  ]] || return 0
    scopes="${BASH_REMATCH[2]-}"
    # Read the names once, into a here-string: a pipe closed early by a match
    # gives node an EPIPE, which it reports as an unhandled error.
    names="$(changelog_plugin_names)"
    local IFS=,
    for scope in $scopes; do
        # Trim the space after a comma in "maps, reader".
        scope="${scope#"${scope%%[![:space:]]*}"}"
        scope="${scope%"${scope##*[![:space:]]}"}"
        [ "$scope" = "plugins" ] && continue
        while IFS=$'\t' read -r plugin_scope name; do
            [ "$plugin_scope" = "$scope" ] && printf '%s\n' "$name"
        done <<< "$names"
    done
}

# The log the AI prompt reads, in the same "- %s%n%b" shape as before, with one
# "[Plugin: Name] " tag per Built-in Plugin scope on each subject line. Tagging
# here means the model never has to guess which commits belong to a Plugin. A
# record separator keeps a subject from being confused with a body line that
# also starts with "- ".
changelog_tagged_log() {
    local range="$1" record subject body tags="" name separator=""
    while IFS= read -r -d $'\x1e' record; do
        # git puts a newline between commits even with format:, so every record
        # but the first starts with one; without this the subject looks empty.
        record="${record#$'\n'}"
        [ -z "$record" ] && continue
        subject="${record%%$'\n'*}"
        if [ "$subject" = "$record" ]; then
            body=""
        else
            body="${record#*$'\n'}"
        fi
        tags=""
        while IFS= read -r name; do
            [ -n "$name" ] && tags+="[Plugin: $name] "
        done < <(changelog_subject_plugins "$subject")
        # git's format: adds one newline between commits, none after the last,
        # and %b drops its trailing newline. Emitting the separator before each
        # record reproduces that shape: a trailing one would jam or pad a log.
        printf '%s' "$separator"
        separator=$'\n'
        if [ -n "$body" ]; then
            printf -- '- %s%s\n%s' "$tags" "$subject" "$body"
        else
            printf -- '- %s%s\n' "$tags" "$subject"
        fi
    done < <(git log --no-merges --pretty=format:'%s%n%b%x1e' "$range")
}

# Build the instruction shared by every AI provider.
# Prints the words the Release Notes check bans in English, comma-separated:
# the internal terms file plus the glossary's _Avoid_ words, read through the
# check's own loadContext so the prompt and the check never disagree. Without
# this list the model wrote glossary-avoided words ("grid", "notifications") in
# most eval runs and the release would stop on them.
#
# The check's --banned mode, not an inline `node -e` import: with -e the
# script path lands in process.argv[1], the check took itself for the CLI,
# and read stdin, which hung a release run from a terminal. </dev/null keeps
# any future stdin read from waiting.
changelog_banned_terms() {
    node "$CHANGELOG_CHECKER" --banned </dev/null
}

build_ai_prompt() {
    local range="$1"
    local commits plugin_names banned
    commits="$(changelog_tagged_log "$range")"
    plugin_names="$(changelog_plugin_name_list)"
    banned="$(changelog_banned_terms)"
    cat <<EOF
You are writing the Release Notes for version $VERSION of "Maibuk", a writing app for book authors.
Below is the git commit log since the previous release, with
Built-in Plugin commits tagged as "[Plugin: X]". Write a concise, professional
section in Markdown following the "Keep a Changelog" style, as an author would
read it in the app's "What's new" dialog.

A tag like "[Plugin: X] " on a commit subject means the commit belongs to the
Built-in Plugin X. A subject can carry more than one tag, for a change shared by
several Plugins. The "plugins" scope is part of Maibuk itself, not a Built-in
Plugin. Never guess which commits belong to a Plugin: the tags are authoritative.
X is the Plugin's name in plugins/<id>/manifest.json ($plugin_names).

Rules:
1. Write for an author reading "What's new" in the app: plain words, no internal terms
   (Frame, Worker, sandbox, WebView, renderer, IME, QuickJS, Preact, Info
   dictionary, page tree, heartbeat, jsdom, E2E) and no commit phrasing.
2. A bullet about a Built-in Plugin starts with "<Name> Plugin: ", where <Name> is
   the Plugin's name in plugins/<id>/manifest.json ($plugin_names). Never translate
   or rewrite <Name>.
3. A "Plugin API: " bullet appears only when the section has a change Plugin
   authors need to know about. Word it for people (what a Plugin can now do), with
   no API version number; method names may appear in backticks.
4. Inside each "### Kind" section, put bullets about Maibuk itself first, then
   Plugin bullets grouped by Plugin in alphabetical order of name, then the
   "Plugin API: " bullet if there is one.
5. When a Plugin commit also changes the Plugin API, write a Plugin bullet for
   what the author sees and fold the API change into that section's "Plugin API: "
   bullet.
6. A bullet is at most 140 characters, prefix included. Aim for
   about 120 characters so a miscount never crosses the limit.

Never use these words, in any case or as part of a plural, outside backticks; a
release with one of them is rejected. Say the same thing in other plain words:
$banned

Format:
- Output ONLY the category sections, each starting with "### " (e.g. "### Added",
  "### Changed", "### Fixed", "### Removed"). Do NOT include a version header.
- Group related commits into one user-facing note, and drop pure noise (version
  bumps, CI tweaks, formatting-only changes).
- One bullet per change, present tense, no commit hashes, no trailing period needed.
- If nothing user-facing changed, output a single "### Changed" with one bullet.
- Do not add any prose before or after the sections.

Commit log (each Built-in Plugin commit is tagged "[Plugin: X] "):
$commits
EOF
}

# Call any OpenAI-compatible /chat/completions endpoint.
# Args: base_url, api_key, model, prompt, [extra curl args...].
# Prints the assistant message text.
#
# Deliberately does NOT use curl --fail: --fail discards the response body, and
# the body is where providers explain the rejection. A silent "request failed"
# is how the missing x-opencode-session header went unnoticed for four releases.
# Instead capture the body plus the status code and report both.
call_chat_completions() {
    local base_url="$1" api_key="$2" model="$3" prompt="$4"
    shift 4
    local payload response status body started=$SECONDS
    # The prompt and payload travel on stdin, never argv: a release with a few
    # hundred commits makes a ~300 KB prompt, past Linux's 128 KB per-argument
    # cap, and exec then fails with "Argument list too long".
    payload="$(printf '%s' "$prompt" | jq -Rs --arg model "$model" \
        '{model: $model, temperature: 0.3, messages: [{role: "user", content: .}]}')"
    response="$(printf '%s' "$payload" | curl -sS -w $'\n%{http_code}' "$base_url/chat/completions" \
        -H "Authorization: Bearer $api_key" \
        -H "Content-Type: application/json" \
        "$@" \
        --data-binary @- 2>&1)" || {
        print_warning "Could not reach $base_url after $((SECONDS - started))s: $response" >&2
        return 1
    }
    status="${response##*$'\n'}"
    body="${response%$'\n'*}"
    if [ "$status" != "200" ]; then
        print_warning "$base_url returned HTTP $status after $((SECONDS - started))s: $(printf '%s' "$body" | head -c 500)" >&2
        return 1
    fi
    printf '%s' "$body" | jq -r '.choices[0].message.content // empty'
}

# opencode Go (https://opencode.ai/docs/go) — an OpenAI-compatible API at
# https://opencode.ai/zen/go/v1. Model id is plain, e.g. "deepseek-v4.1-flash".
generate_with_opencode() {
    local prompt="$1"
    if [ -z "${OPENCODE_API_KEY:-}" ]; then
        print_warning "CHANGELOG_AI_PROVIDER=opencode but OPENCODE_API_KEY is not set." >&2
        return 1
    fi
    if [ -z "${CHANGELOG_AI_MODEL:-}" ]; then
        print_warning "CHANGELOG_AI_MODEL is not set (e.g. deepseek-v4.1-flash)." >&2
        return 1
    fi
    local base_url="${OPENCODE_BASE_URL:-https://opencode.ai/zen/go/v1}"
    # opencode Go rejects requests without x-opencode-session (HTTP 400
    # MissingSessionID). The docs ask for "a stable session ID for each
    # conversation"; one changelog is one conversation, so key it on the version
    # being released. Stable across retries of the same release, which also lets
    # their prompt cache hit on a second attempt.
    print_status "AI changelog: trying $CHANGELOG_AI_MODEL on OpenCode Go..." >&2
    local started=$SECONDS result
    # On failure call_chat_completions has already logged why and how long.
    result="$(call_chat_completions "$base_url" "$OPENCODE_API_KEY" "$CHANGELOG_AI_MODEL" "$prompt" \
        -H "x-opencode-session: maibuk-changelog-${VERSION:-dev}")" || return 1
    print_status "AI changelog: OpenCode Go answered in $((SECONDS - started))s." >&2
    printf '%s' "$result"
}

# True when $1 holds at least one "### " category section.
is_changelog_section() {
    printf '%s' "$1" | grep -q '^### '
}

# Keeps the reply from its first "### " line on, so a model's preamble ("Here
# is your changelog:") or an opening code fence never reaches CHANGELOG.md, and
# drops bare ``` fence lines and trailing whitespace. (Trailing blank lines go
# when the caller captures the output with $(...).)
extract_changelog_section() {
    printf '%s\n' "$1" | awk 'found || /^### /{found=1; print}' | grep -v '^```[a-z]*[[:space:]]*$' |
        sed -e 's/[[:space:]]*$//'
}

# OpenCode Zen and OpenCode Go both list their models at /models without auth.
# There is no price field, so a free model is recognised by its "-free" id
# suffix alone (which leaves out free models without the suffix, e.g.
# big-pickle). Args: [base url, label], defaulting to Zen. Prints one id per
# line, in the order the API lists them.
fetch_free_models() {
    local base_url="${1:-https://opencode.ai/zen/v1}" label="${2:-OpenCode Zen}"
    local response status body
    response="$(curl -sS -w $'\n%{http_code}' "$base_url/models" 2>&1)" || {
        print_warning "AI changelog: could not reach $label: $response" >&2
        return 1
    }
    status="${response##*$'\n'}"
    body="${response%$'\n'*}"
    if [ "$status" != "200" ]; then
        print_warning "AI changelog: $label /models returned HTTP $status: $(printf '%s' "$body" | head -c 500)" >&2
        return 1
    fi
    printf '%s' "$body" | jq -r '.data[]?.id | select(endswith("-free"))'
}

# Reads free model ids on stdin and prints the ones to try, in order: the free
# variant of the configured model first (when listed), then the rest in list
# order, capped at FREE_MODEL_ATTEMPTS. A model id that already ends in "-free"
# is its own free variant.
FREE_MODEL_ATTEMPTS=5
order_free_models() {
    local base="${1%-free}" preferred="" models
    [ -n "$base" ] && preferred="$base-free"
    models="$(cat)"
    {
        if [ -n "$preferred" ]; then
            printf '%s\n' "$models" | grep -Fx -- "$preferred" || true
        fi
        printf '%s\n' "$models" | grep -Fvx -- "$preferred" || true
    } | grep -v '^$' | head -n "$FREE_MODEL_ATTEMPTS"
}

# First fallback for when the configured Go model fails (usage limit, outage,
# bad reply): Go also lists free models ("-free" ids), and unlike Zen's free
# tier they answer the plain API with the Go key, even after the Go usage
# limit is reached (checked live: GoUsageLimitError on the paid model, 200 on
# the free ones). No CLI, so they are faster to reach than Zen's. Same order
# and cap as the Zen tier. Args: prompt, [accept function] (see
# generate_with_free_models).
generate_with_go_free_models() {
    local prompt="$1" accept="${2:-is_changelog_section}"
    local base_url="${OPENCODE_BASE_URL:-https://opencode.ai/zen/go/v1}"
    local models model result started attempt=0 total found
    print_status "AI changelog: fetching free models from OpenCode Go..." >&2
    models="$(fetch_free_models "$base_url" "OpenCode Go")" || return 1
    found="$(printf '%s' "$models" | grep -c . || true)"
    models="$(printf '%s\n' "$models" | order_free_models "${CHANGELOG_AI_MODEL:-}")"
    if [ -z "$models" ]; then
        print_warning "AI changelog: OpenCode Go lists no free models." >&2
        return 1
    fi
    total="$(printf '%s\n' "$models" | wc -l | tr -d ' ')"
    print_status "AI changelog: $found free models found on OpenCode Go; trying up to $total: $(printf '%s' "$models" | paste -sd ' ' -)" >&2
    while IFS= read -r model; do
        attempt=$((attempt + 1))
        print_status "AI changelog: attempt $attempt/$total, $model (OpenCode Go, free)..." >&2
        started=$SECONDS
        # On failure call_chat_completions has already logged why and how long.
        # Its stdin is the payload pipe, so it cannot eat this loop's list.
        result="$(call_chat_completions "$base_url" "$OPENCODE_API_KEY" "$model" "$prompt" \
            -H "x-opencode-session: maibuk-changelog-${VERSION:-dev}")" || continue
        if "$accept" "$result"; then
            print_status "AI changelog: written by $model (OpenCode Go, free) in $((SECONDS - started))s." >&2
            printf '%s' "$result"
            return 0
        fi
        print_warning "AI changelog: $model replied with an unusable section after $((SECONDS - started))s." >&2
    done <<< "$models"
    return 1
}

# opencode config for the free-model runs. `opencode run` is a full agent, and
# a non-interactive run auto-approves every tool the config allows (a global
# "permission": "allow" allows all of them). The prompt carries commit
# messages, which are untrusted text, so every tool that can run commands or
# code, write, fetch, ask, or leave the working directory is denied (checked
# live: a prompt-injected "touch" ran under the default config). Denying "*"
# instead is rejected by the free tier (HTTP 403 FreeTierError), so glob, grep
# and read stay, confined to an empty directory by external_directory.
CHANGELOG_OPENCODE_CONFIG='{"permission":{"bash":"deny","edit":"deny","webfetch":"deny","websearch":"deny","external_directory":"deny","task":"deny","skill":"deny","execute":"deny","question":"deny"}}'

# Zen's free tier rejects direct API calls (HTTP 403 FreeTierError: "can only
# be used from within OpenCode"), so the free models go through the opencode
# CLI, with CHANGELOG_OPENCODE_CONFIG, from an empty working directory.
# The prompt goes on stdin (too big for argv, see call_chat_completions), which
# also keeps the CLI off the model list the caller loops over on its stdin.
# release.sh exports .env, and the CLI reads OPENCODE_API_KEY and
# OPENCODE_BASE_URL from the environment; a bad key there (the same one that
# just failed on Go) fails every free call with "Reconnect OpenCode Console to
# continue." So the CLI runs without them, on its own stored login.
# Args: model id (no provider prefix), prompt. Prints the reply text, one text
# part per line group. On failure logs one warning with the reason.
call_opencode_cli() {
    local model="$1" prompt="$2"
    (
        started=$SECONDS
        tmp="$(mktemp -d)" || exit 1
        # The temp dir goes even on Ctrl-C, likely here since there is no time
        # limit: bash runs the EXIT trap when a signal ends the subshell.
        trap 'rm -rf "$tmp"' EXIT
        mkdir "$tmp/cwd" && cd "$tmp/cwd" || exit 1
        # stdout and stderr stay apart: stderr lines interleaved into the JSON
        # stream could split a large event and silently drop it.
        env -u OPENCODE_API_KEY -u OPENCODE_BASE_URL OPENCODE_CONFIG_CONTENT="$CHANGELOG_OPENCODE_CONFIG" \
            opencode run --standalone -m "opencode/$model" --format json \
            <<< "$prompt" > "$tmp/out" 2> "$tmp/err"
        status=$?
        error="$(jq -Rr 'fromjson? | objects | select(.type == "error") | .error.message // .error.type // "error"' \
            < "$tmp/out" 2>/dev/null | head -n 1)"
        if [ "$status" -ne 0 ] || [ -n "$error" ]; then
            print_warning "AI changelog: $model failed after $((SECONDS - started))s (exit $status): ${error:-$(tail -c 500 "$tmp/err")}" >&2
            exit 1
        fi
        # An agent run can emit several text parts (narration, then the answer);
        # keep them apart so extract_changelog_section can find the "### " line.
        jq -Rrn '[inputs | fromjson? | objects | select(.type == "text") | .part.text // empty] | join("\n")' \
            < "$tmp/out" 2>/dev/null
    )
}

# Last fallback, for when OpenCode Go and its free models fail: try Zen's free
# models one by one until one returns a reply the caller accepts. No time limit:
# free models can be slow, so every attempt logs before and after.
# Args: prompt, [accept function]. The accept function gets the raw reply and
# decides whether it is usable; it defaults to is_changelog_section, and the
# translation path passes one that also compares the structure with English.
generate_with_free_models() {
    local prompt="$1" accept="${2:-is_changelog_section}"
    local models model result started attempt=0 total found
    if ! command -v opencode >/dev/null 2>&1; then
        print_warning "AI changelog: opencode CLI not found; cannot try the free models." >&2
        return 1
    fi
    print_status "AI changelog: fetching free models from OpenCode Zen..." >&2
    models="$(fetch_free_models)" || return 1
    found="$(printf '%s' "$models" | grep -c . || true)"
    models="$(printf '%s\n' "$models" | order_free_models "${CHANGELOG_AI_MODEL:-}")"
    if [ -z "$models" ]; then
        print_warning "AI changelog: OpenCode Zen lists no free models." >&2
        return 1
    fi
    total="$(printf '%s\n' "$models" | wc -l | tr -d ' ')"
    print_status "AI changelog: $found free models found; trying up to $total: $(printf '%s' "$models" | paste -sd ' ' -)" >&2
    while IFS= read -r model; do
        attempt=$((attempt + 1))
        print_status "AI changelog: attempt $attempt/$total, $model (free, may be slow)..." >&2
        started=$SECONDS
        # On failure call_opencode_cli has already logged why and how long.
        result="$(call_opencode_cli "$model" "$prompt")" || continue
        if "$accept" "$result"; then
            print_status "AI changelog: written by $model (OpenCode Zen, free) in $((SECONDS - started))s." >&2
            printf '%s' "$result"
            return 0
        fi
        print_warning "AI changelog: $model replied with an unusable section after $((SECONDS - started))s." >&2
    done <<< "$models"
    return 1
}

# The opencode provider chain: the configured Go model, then Go's free models,
# then Zen's free models, until the accept function takes a reply. Each tier
# logs its own failures; every success ends with one "written by" line.
# Args: prompt, accept function. Prints the accepted reply.
generate_with_opencode_chain() {
    local prompt="$1" accept="$2" result
    result="$(generate_with_opencode "$prompt")" || result=""
    if "$accept" "$result"; then
        print_status "AI changelog: written by ${CHANGELOG_AI_MODEL:-} on OpenCode Go." >&2
        printf '%s' "$result"
        return 0
    fi
    [ -n "$result" ] &&
        print_warning "AI changelog: OpenCode Go replied with an unusable section; trying the free models." >&2
    # Go's free models need the Go key; without one generate_with_opencode has
    # already said so, and only Zen's (CLI login) are left.
    if [ -n "${OPENCODE_API_KEY:-}" ] &&
        result="$(generate_with_go_free_models "$prompt" "$accept")"; then
        printf '%s' "$result"
        return 0
    fi
    generate_with_free_models "$prompt" "$accept"
}

# Any other OpenAI-compatible /chat/completions endpoint (OpenAI, OpenRouter, ...).
generate_with_openai() {
    local prompt="$1"
    if [ -z "${OPENAI_API_KEY:-}" ]; then
        print_warning "CHANGELOG_AI_PROVIDER=openai but OPENAI_API_KEY is not set." >&2
        return 1
    fi
    local base_url="${OPENAI_BASE_URL:-https://api.openai.com/v1}"
    local model="${CHANGELOG_AI_MODEL:-gpt-4o-mini}"
    call_chat_completions "$base_url" "$OPENAI_API_KEY" "$model" "$prompt"
}

# Returns the changelog section body (the "### ..." blocks, no version header).
generate_changelog() {
    local range="$1"
    local provider="${CHANGELOG_AI_PROVIDER:-}"
    # author: who wrote the section, for the closing log line. Left empty for
    # opencode, whose chain already logged it (it runs in a subshell, so it
    # cannot hand the winning model back any other way).
    local prompt result author=""

    if [ -n "$provider" ]; then
        prompt="$(build_ai_prompt "$range")"
        case "$provider" in
            opencode)
                # The chain logs which model wrote it.
                result="$(generate_with_opencode_chain "$prompt" is_changelog_section)" || result=""
                ;;
            openai)
                result="$(generate_with_openai "$prompt")" || result=""
                author="${CHANGELOG_AI_MODEL:-gpt-4o-mini} via provider 'openai'"
                ;;
            *)
                print_warning "Unknown CHANGELOG_AI_PROVIDER '$provider'; using fallback." >&2
                result=""
                ;;
        esac
        # Require a real section ("### ") and drop anything the model put
        # around it.
        if is_changelog_section "$result"; then
            [ -n "$author" ] && print_status "AI changelog: written by $author." >&2
            extract_changelog_section "$result"
            return 0
        fi
        print_warning "AI changelog unavailable; falling back to a grouped commit list." >&2
    fi

    generate_fallback_changelog "$range"
}

# --- Localized Release Notes (ADR 0034) ------------------------------------
#
# Every Release ships every app language: the finished English section is
# translated one to one into each other language, and each language keeps its
# own changelog file after its own preamble. The translated files are never
# created here; a missing one is an error, since its header is hand-written.

# The app languages live where the app's translations do; UI term pairs come
# from the glossary's `_UI_` lines.
CHANGELOG_LOCALES_DIR="${CHANGELOG_LOCALES_DIR:-src/locales}"
CHANGELOG_GLOSSARY="${CHANGELOG_GLOSSARY:-GLOSSARY.md}"

# Every app language that is not English, one per line, in file order.
changelog_languages() {
    local dir="${1:-$CHANGELOG_LOCALES_DIR}" file
    for file in "$dir"/*.json; do
        [ -f "$file" ] || continue
        file="${file##*/}"
        file="${file%.json}"
        [ "$file" = "en" ] && continue
        printf '%s\n' "$file"
    done | sort
}

# The changelog file a language ships: CHANGELOG.md for English.
changelog_file() {
    if [ "$1" = "en" ]; then
        printf 'CHANGELOG.md\n'
    else
        printf 'CHANGELOG.%s.md\n' "$1"
    fi
}

# Every changelog file a Release touches: English first, then each language.
changelog_files() {
    local locale
    changelog_file en
    for locale in $(changelog_languages); do
        changelog_file "$locale"
    done
}

# Human-readable language name for the prompt. Node's Intl knows every code
# the app ships; without node, or for a code it rejects, the code stands for
# itself, which still names the target language unambiguously.
changelog_language_name() {
    local code="$1" name=""
    if command -v node >/dev/null 2>&1; then
        name="$(node -e '
            try {
                const name = new Intl.DisplayNames(["en"], { type: "language" }).of(process.argv[1]);
                if (name) process.stdout.write(name);
            } catch {
                process.exit(1);
            }
        ' "$code" 2>/dev/null)" || name=""
    fi
    if [ -n "$name" ]; then
        printf '%s\n' "$name"
    else
        printf '%s\n' "$code"
    fi
}

# Prints "English<TAB>translation" for every UI term pair the glossary pins for
# this language, in file order. A `_UI_` line holds one or more
# "en \"...\" / es \"...\"" groups separated by ";"; a group missing either
# side is skipped, and lists are paired by position. Nothing else on the line
# (a note after the labels, a "(known mismatch)" marker) is read.
changelog_glossary_pairs() {
    local glossary="${1:-$CHANGELOG_GLOSSARY}" locale="$2"
    [ -f "$glossary" ] || return 0
    awk -v lang="$locale" '
        function strings(text,    out, s) {
            out = ""
            while (match(text, /"[^"]*"/)) {
                s = substr(text, RSTART + 1, RLENGTH - 2)
                out = out (out == "" ? "" : "\001") s
                text = substr(text, RSTART + RLENGTH)
            }
            return out
        }
        /^_UI_: / {
            groups = split(substr($0, 7), parts, ";")
            for (g = 1; g <= groups; g++) {
                group = parts[g]
                en_at = index(group, "en \"")
                lg_at = index(group, lang " \"")
                if (en_at == 0 || lg_at == 0) continue
                # Each side stops where the other starts, so quoted labels
                # never leak into the other language list.
                if (en_at < lg_at) {
                    en_text = substr(group, en_at, lg_at - en_at)
                    lg_text = substr(group, lg_at)
                } else {
                    lg_text = substr(group, lg_at, en_at - lg_at)
                    en_text = substr(group, en_at)
                }
                en_list = strings(en_text)
                lg_list = strings(lg_text)
                if (en_list == "" || lg_list == "") continue
                n_en = split(en_list, ens, "\001")
                n_lg = split(lg_list, lgs, "\001")
                for (i = 1; i <= n_en && i <= n_lg; i++)
                    printf "%s\t%s\n", ens[i], lgs[i]
            }
        }
    ' "$glossary"
}

# The shape the parity guard compares: every "### Kind" with its item count, in
# order. Two sections of the same kind stay separate, so a repetition cannot
# cancel out.
changelog_structure_signature() {
    printf '%s\n' "$1" | awk '
        /^### / {
            if (seen) print kind "\t" count
            kind = substr($0, 5); count = 0; seen = 1; next
        }
        /^- / { count++ }
        END { if (seen) print kind "\t" count }
    '
}

# Whether a provider's reply is the English section's translation: after the
# same extraction the generated section goes through, its kinds and item counts
# must equal the English ones. Reads CHANGELOG_ENGLISH_STRUCTURE, set by
# translate_changelog so the accept callback can compare across the provider
# chain's subshells.
changelog_translation_ok() {
    local cleaned
    [ -n "${CHANGELOG_ENGLISH_STRUCTURE:-}" ] || return 1
    cleaned="$(extract_changelog_section "$1")"
    [ -n "$cleaned" ] || return 1
    [ "$(changelog_structure_signature "$cleaned")" = "$CHANGELOG_ENGLISH_STRUCTURE" ]
}

# Build the prompt that translates one Release section into one language. The
# glossary pairs carry the shipped UI labels, so a translated bullet uses the
# same words as the screen it describes. Plugin names are manifest names, so they
# are kept, while the English "<Name> Plugin: " prefix becomes "Plugin <Name>: "
# in every other language. The word Plugin is glossary vocabulary: it is never
# translated, so "Plugin API: " becomes e.g. Spanish "API de Plugin: ".
build_translation_prompt() {
    local english="$1" locale="$2" language pairs plugin_names
    language="$(changelog_language_name "$locale")"
    plugin_names="$(changelog_plugin_name_list)"
    pairs="$(changelog_glossary_pairs "$CHANGELOG_GLOSSARY" "$locale" |
        awk -F '\t' 'NF >= 2 { printf "- \"%s\" -> \"%s\"\n", $1, $2 }')"
    [ -z "$pairs" ] && pairs="- (none recorded)"
    cat <<EOF
You are translating the Release Notes for version $VERSION of "Maibuk", a writing
app for book authors, from English into $language. Translate the section below
and nothing else.

Rules:
- Keep every "### Kind" line unchanged; do not translate the section headings.
- Keep backticked code and every link target unchanged.
- Output exactly one translated bullet for every English bullet, in the same order.
- Keep the same sections in the same order as the English section.
- Do not add prose, notes or code fences before or after the sections.
- Keep every Built-in Plugin name untranslated: $plugin_names.
  A name is the manifest name of the Plugin, not a word to translate.
- In English a Plugin bullet starts "<Name> Plugin: "; in every other language it
  starts "Plugin <Name>: " (for example "Plugin Reader: "). Keep <Name> exactly as
  in English; only the position of the word Plugin changes.
- The word "Plugin" is glossary vocabulary and is never translated. Translate
  "Plugin API: " with the target language's word for API followed by Plugin, for
  example Spanish "API de Plugin: ".

UI term pairs (English -> target language), use the translated term:
$pairs

English section:
$english
EOF
}

# Tries the configured provider chain in order — OpenCode Go, then Go's free
# models, then OpenCode Zen's free models (or the single `openai` provider) — until the accept
# function takes a reply. Args: prompt, accept function. Prints the accepted
# reply. The accept function only sees the reply; translators set
# CHANGELOG_ENGLISH_STRUCTURE before calling.
generate_with_provider_chain() {
    local prompt="$1" accept="$2" provider="${CHANGELOG_AI_PROVIDER:-}" result
    case "$provider" in
        opencode)
            if result="$(generate_with_opencode_chain "$prompt" "$accept")"; then
                printf '%s' "$result"
                return 0
            fi
            ;;
        openai)
            result="$(generate_with_openai "$prompt")" || result=""
            if "$accept" "$result"; then
                printf '%s' "$result"
                return 0
            fi
            ;;
        "")
            print_warning "AI changelog: no CHANGELOG_AI_PROVIDER is configured; cannot translate." >&2
            ;;
        *)
            print_warning "Unknown CHANGELOG_AI_PROVIDER '$provider'; cannot translate." >&2
            ;;
    esac
    return 1
}

# Translates one English section into one language. Prints the cleaned
# translated section, or returns non-zero when no provider produced a reply
# with the English structure.
translate_changelog() {
    local english="$1" locale="$2" prompt reply
    prompt="$(build_translation_prompt "$english" "$locale")"
    CHANGELOG_ENGLISH_STRUCTURE="$(changelog_structure_signature "$english")"
    print_status "AI changelog: translating into '$locale'..." >&2
    reply="$(generate_with_provider_chain "$prompt" changelog_translation_ok)" || return 1
    extract_changelog_section "$reply"
}

# Translates the English section into every other app language and writes each
# translated body to <dir>/<locale>. Nothing is written to the repo, so a
# failure leaves it untouched. Fails, naming the language, when that language's
# changelog file is missing (checked before any AI call) or when every provider
# failed for it.
# Args: English section, output dir.
translate_changelog_all() {
    local english="$1" dir="$2" locale languages translated
    languages="$(changelog_languages)"
    if [ -z "$languages" ]; then
        print_warning "No app language other than English; nothing to translate." >&2
        return 0
    fi
    for locale in $languages; do
        if [ ! -f "$(changelog_file "$locale")" ]; then
            print_warning "Missing changelog file $(changelog_file "$locale") for language '$locale'. A translated changelog is never created; add it (or remove the locale) first." >&2
            return 1
        fi
    done
    for locale in $languages; do
        if ! translated="$(translate_changelog "$english" "$locale")"; then
            print_warning "Could not translate the Release Notes into '$locale': every AI provider failed or replied with a different structure." >&2
            return 1
        fi
        printf '%s\n' "$translated" > "$dir/$locale"
    done
}

# Prints the translated entries for the dry run, each under its language code.
# Args: translations dir, version, date.
changelog_print_translations() {
    local dir="$1" version="$2" date="$3" locale
    for locale in $(changelog_languages); do
        printf '\n[%s]\n\n%s\n' "$locale" \
            "## [$version] - $date"$'\n\n'"$(cat "$dir/$locale")"
    done
}

# --- Release Notes check ---------------------------------------------------
#
# The rules are enforced by scripts/release-notes-check.mjs, the same checker
# the guard uses: a release must not ship a section the guard would reject.
# English arrives as text (fed on stdin); each translation is read from the file
# translate_changelog_all wrote. Every violation is printed as the checker emits
# it and any failure makes the whole check fail.
# Args: English section, translations dir.
CHANGELOG_CHECKER="${CHANGELOG_CHECKER:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/release-notes-check.mjs}"

changelog_check_release_notes() {
    local english="$1" dir="$2" locale output status=0
    if ! output="$(printf '%s\n' "$english" | node "$CHANGELOG_CHECKER" --lang en 2>&1)"; then
        printf '%s\n' "$output" >&2
        status=1
    fi
    for locale in $(changelog_languages); do
        if [ ! -f "$dir/$locale" ]; then
            printf 'missing translated section for locale %s at %s\n' "$locale" "$dir/$locale" >&2
            status=1
            continue
        fi
        if ! output="$(node "$CHANGELOG_CHECKER" --lang "$locale" "$dir/$locale" 2>&1)"; then
            printf '%s\n' "$output" >&2
            status=1
        fi
    done
    return "$status"
}

# --- The changelog file ----------------------------------------------------
#
# Preamble written when the changelog file does not exist yet. It is the only
# hardcoded preamble: an existing file keeps its own, so a translated header is
# never overwritten when a new Release is inserted.
CHANGELOG_DEFAULT_HEADER="# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
"

# Prints the latest Release section of a changelog file without its "## ["
# heading line, as the GitHub Release body. Stops at the next "## [" heading and
# keeps the blank lines before it, so the body stays byte-identical to
# `awk '/^## \[/{c++} c==1' file | tail -n +2`; stops at the closing
# "> Older releases are listed ..." blockquote too, dropping the blank lines
# before it. Prints nothing when the file is missing, which leaves the release
# on GitHub's generated notes.
changelog_latest_release_body() {
    local file="$1"
    [ -f "$file" ] || return 0
    # Blank lines are buffered instead of printed: only the ones before the
    # closing note must go, while a section that ends at the next heading keeps
    # its trailing blank line. END flushes them unless the note stopped us.
    awk '
        /^## \[/ { if (seen) exit; seen = 1; next }
        !seen { next }
        /^> Older releases are listed/ { at_note = 1; exit }
        /^[[:space:]]*$/ { blank = blank "\n"; next }
        { if (blank != "") { printf "%s", blank; blank = "" } print }
        END { if (!at_note) printf "%s", blank }
    ' "$file"
}

# Inserts a Release section at the top of a changelog file, right after its
# existing preamble (everything before the first "## [" heading), and keeps the
# rest of the file byte-for-byte, closing note included. The header is used only
# to create the file when it is missing.
# Args: file, new entry ("## [version] - date" plus its body), [header].
changelog_insert_release() {
    local file="$1" entry="$2"
    local header="${3:-$CHANGELOG_DEFAULT_HEADER}"
    local first tmp

    if [ ! -f "$file" ]; then
        {
            printf '%s\n' "$header"
            printf '%s\n' "$entry"
        } > "$file"
        return 0
    fi

    first="$(grep -n -m1 '^## \[' "$file" | cut -d: -f1 || true)"
    tmp="$(mktemp)"

    if [ -n "$first" ]; then
        head -n "$((first - 1))" "$file" > "$tmp"
    else
        cat "$file" > "$tmp"
    fi

    # One blank line between the preamble and the new heading: add the missing
    # part. (A last line without a trailing newline gets one first.)
    if [ -s "$tmp" ]; then
        [ -n "$(tail -c 1 "$tmp")" ] && printf '\n' >> "$tmp"
        [ -n "$(tail -n 1 "$tmp")" ] && printf '\n' >> "$tmp"
    fi

    {
        printf '%s\n\n' "$entry"
        if [ -n "$first" ]; then
            tail -n +"$first" "$file"
        fi
    } >> "$tmp"

    mv "$tmp" "$file"
}

# Inserts the English Release and every translated one into its language's
# changelog file, after each file's own preamble. Translated files never get the
# default header: they must already exist.
# Args: translations dir, version, date, English section.
changelog_insert_releases() {
    local dir="$1" version="$2" date="$3" english="$4" locale entry
    changelog_insert_release "$(changelog_file en)" "## [$version] - $date"$'\n\n'"$english"
    for locale in $(changelog_languages); do
        entry="$(cat "$dir/$locale")"
        changelog_insert_release "$(changelog_file "$locale")" "## [$version] - $date"$'\n\n'"$entry"
    done
}
