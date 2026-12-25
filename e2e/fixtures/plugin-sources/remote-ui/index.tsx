import { servePluginUi } from "@/plugin-sdk/worker-ui";
import { createRemoteElement } from "@remote-dom/core/elements";
import { createElement, useState } from "react";
import { createPluginClient, ui } from "@/plugin-sdk";

if (typeof customElements !== "undefined" && customElements.get("maibuk-evil") === undefined) {
  customElements.define("maibuk-evil", createRemoteElement({}));
}

function Panel() {
  const [value, setValue] = useState("");
  const [runs, setRuns] = useState(0);
  const [broken, setBroken] = useState(false);
  const [accent, setAccent] = useState("#3B82F6");
  const [strength, setStrength] = useState(1.5);

  return (
    <ui.View direction="column" gap="md">
      <ui.Heading>Remote UI fixture</ui.Heading>
      <ui.TextField
        label="Search"
        value={value}
        onInput={(event) => setValue(event.detail)}
        onChange={(event) => setValue(event.detail)}
      />
      <ui.Text>{`Searching: ${value}`}</ui.Text>
      <ui.Button onPress={() => setRuns((count) => count + 1)}>Run</ui.Button>
      <ui.Text>{`Runs: ${runs}`}</ui.Text>
      <ui.ColorPicker
        label="Accent"
        value={accent}
        swatches={["#3B82F6", "#EF4444", "#22C55E"]}
        onChange={(event) => setAccent(event.detail)}
      />
      <ui.Text>{`Accent: ${accent}`}</ui.Text>
      <ui.Slider
        label="Strength"
        value={strength}
        minValue={0.5}
        maxValue={5}
        step={0.1}
        onChange={(event) => setStrength(event.detail)}
      />
      <ui.Text>{`Strength: ${strength.toFixed(1)}`}</ui.Text>
      <ui.Button onPress={() => setBroken(true)}>Break</ui.Button>
      {broken ? createElement("maibuk-evil") : null}
    </ui.View>
  );
}

const GALLERY_CSS = `
:is([role="columnheader"], caption) { text-transform: uppercase; font-size: 0.7rem; letter-spacing: 0.08em }
`;

function Gallery() {
  const [tab, setTab] = useState("overview");
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [rowExpanded, setRowExpanded] = useState(false);
  const [disclosure, setDisclosure] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [progress, setProgress] = useState(2);
  const [menuRun, setMenuRun] = useState("");

  return (
    <ui.Surface css={GALLERY_CSS}>
      <ui.Heading level={2}>Kit gallery</ui.Heading>
      <ui.Text tone="muted">Organization, overlays, feedback, and Plugin CSS.</ui.Text>

      <ui.Tabs
        label="Gallery sections"
        items={[
          { value: "overview", label: "Overview" },
          { value: "details", label: "Details" },
        ]}
        selectedKey={tab}
        onChange={(event) => setTab(event.detail)}
      >
        <ui.Text>{`Panel: ${tab}`}</ui.Text>
      </ui.Tabs>

      <ui.Disclosure
        label="Advanced options"
        isExpanded={disclosure}
        onExpandedChange={(event) => setDisclosure(event.detail)}
      >
        <ui.Text>Advanced options panel</ui.Text>
      </ui.Disclosure>

      <ui.Collection
        label="Chapters"
        selectionMode="single"
        selectedKeys={selected}
        onSelectionChange={(event) => setSelected([...event.detail])}
      >
        <ui.CollectionRow
          id="one"
          label="Chapter one"
          description="12 words"
          isExpandable
          isExpanded={rowExpanded}
          onExpandedChange={(event) => setRowExpanded(event.detail)}
        >
          <ui.Text>Chapter one summary</ui.Text>
        </ui.CollectionRow>
        <ui.CollectionRow
          id="two"
          label="Chapter two"
          menuItems={[
            { value: "rename", label: "Rename" },
            { value: "delete", label: "Delete" },
          ]}
          onMenuAction={(event) => setMenuRun(event.detail)}
        />
        <ui.CollectionRow id="three" label="Chapter three" />
      </ui.Collection>
      <ui.Status>{menuRun ? `Menu action: ${menuRun}` : "No menu action yet"}</ui.Status>

      <ui.Table
        label="Statistics"
        columns={[
          { value: "name", label: "Name" },
          { value: "words", label: "Words" },
        ]}
      >
        <ui.TableRow
          cells={[
            { value: "name", label: "Chapter one" },
            { value: "words", label: "1200" },
          ]}
        />
        <ui.TableRow
          cells={[
            { value: "name", label: "Chapter two" },
            { value: "words", label: "980" },
          ]}
        />
      </ui.Table>

      <ui.ProgressBar label="Exporting" value={progress} maxValue={4} />
      <ui.Button variant="secondary" onPress={() => setProgress((value) => Math.min(4, value + 1))}>
        Advance
      </ui.Button>
      <ui.Status tone="success">Export finished</ui.Status>
      <ui.EmptyState title="No notes yet" description="Notes you add appear here." />
      <ui.View direction="row" gap="sm" wrap>
        <ui.Stat label="Words today" value={12345} delta={320} tone="success" />
        <ui.Stat label="Open notes" value={42} delta={-3} tone="danger" />
      </ui.View>
      <ui.View direction="row" gap="sm" wrap>
        <ui.Badge label="Draft" />
        <ui.Badge label="In review" tone="info" />
        <ui.Badge label="Published" tone="success" />
        <ui.Badge label="Overdue" tone="warning" />
        <ui.Badge label="Blocked" tone="danger" />
      </ui.View>
      <ui.Card title="Chapter summary">
        <ui.Text tone="muted">Three scenes, one open question.</ui.Text>
      </ui.Card>
      <ui.Text>
        Revise <ui.Strong>chapter two</ui.Strong> before <ui.Emphasis>Friday</ui.Emphasis>, run{" "}
        <ui.Code>wordcount</ui.Code>, and read{" "}
        <ui.Link href="https://example.com/style">the style guide</ui.Link>.
      </ui.Text>
      <ui.Timeline label="Revision history">
        <ui.TimelineItem title="Draft started" time={Date.UTC(2026, 0, 2, 9, 30)}>
          <ui.Text>Outlined the first act.</ui.Text>
        </ui.TimelineItem>
        <ui.TimelineItem title="Sent to editor" time={Date.UTC(2026, 1, 14, 16, 0)} />
      </ui.Timeline>
      <ui.Chart
        title="Words per week"
        type="bar"
        labels={["Mon", "Tue", "Wed", "Thu", "Fri"]}
        series={[
          { name: "Draft", values: [1200, 800, null, 1500, 950] },
          { name: "Revision", values: [300, 450, 600, 200, 500] },
        ]}
        unit="words"
      />
      <ui.Chart
        title="Time by chapter"
        type="donut"
        labels={["One", "Two", "Three"]}
        series={[{ name: "Minutes", values: [90, 45, 30] }]}
        height="sm"
      />

      <ui.View direction="row" gap="sm" wrap>
        <ui.Button onPress={() => setModalOpen(true)}>Open modal</ui.Button>
        <ui.Button variant="destructive" onPress={() => setConfirmOpen(true)}>
          Delete chapter
        </ui.Button>
        <ui.Popover label="More options">
          <ui.Text>Popover body</ui.Text>
        </ui.Popover>
        <ui.Tooltip content="Saved locally">
          <ui.Button variant="ghost">Tooltip target</ui.Button>
        </ui.Tooltip>
      </ui.View>

      <ui.Modal
        title="Chapter details"
        isOpen={modalOpen}
        onOpenChange={(event) => setModalOpen(event.detail)}
      >
        <ui.Text>Modal body</ui.Text>
      </ui.Modal>
      <ui.ConfirmDialog
        title="Delete chapter?"
        description="This cannot be undone."
        isDestructive
        isOpen={confirmOpen}
        onConfirm={() => setConfirmOpen(false)}
        onOpenChange={(event) => setConfirmOpen(event.detail)}
      />
    </ui.Surface>
  );
}

if (
  typeof self !== "undefined" &&
  typeof WorkerGlobalScope !== "undefined" &&
  self instanceof WorkerGlobalScope
) {
  self.onmessage = (event) => {
    const port = event.ports && event.ports[0];
    if (!port) return;
    const client = createPluginClient(port);
    servePluginUi(client, {
      pages: { panel: Panel, gallery: Gallery },
      onHostRequest: (method) => {
        if (method === "health.check") return "pong";
        throw new Error(`No handler for ${method}`);
      },
    });
    self.postMessage({ kind: "maibuk:plugin-ready" });
  };
}
