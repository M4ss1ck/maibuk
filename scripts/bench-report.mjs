export function benchmarkEntries(report) {
  const entries = [];
  for (const file of report?.files ?? []) {
    for (const group of file.groups ?? []) {
      for (const benchmark of group.benchmarks ?? []) {
        if (
          typeof benchmark.mean !== "number" ||
          typeof benchmark.p99 !== "number" ||
          typeof benchmark.sampleCount !== "number"
        ) {
          continue;
        }
        entries.push({
          groupName: group.fullName,
          name: benchmark.name,
          displayName: `${group.fullName.split(" > ").at(-1)} > ${benchmark.name}`,
          mean: benchmark.mean,
          p99: benchmark.p99,
          samples: benchmark.sampleCount,
        });
      }
    }
  }
  for (const testResult of report?.testResults ?? []) {
    for (const assertion of testResult.assertionResults ?? []) {
      for (const benchmark of assertion.benchmarks ?? []) {
        for (const task of benchmark.tasks ?? []) {
          const latency = task.latency;
          if (
            typeof benchmark.name !== "string" ||
            typeof task.name !== "string" ||
            typeof latency?.mean !== "number" ||
            typeof latency?.p99 !== "number" ||
            typeof latency?.samplesCount !== "number"
          ) {
            continue;
          }
          entries.push({
            groupName: benchmark.name,
            name: task.name,
            displayName: benchmark.name.endsWith(task.name)
              ? benchmark.name
              : `${benchmark.name} > ${task.name}`,
            mean: latency.mean,
            p99: latency.p99,
            samples: latency.samplesCount,
          });
        }
      }
    }
  }
  return entries;
}
