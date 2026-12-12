export function benchmarkEntries(report) {
  const entries = [];
  for (const file of report?.files ?? []) {
    for (const group of file.groups ?? []) {
      for (const benchmark of group.benchmarks ?? []) {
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
          entries.push({
            groupName: benchmark.name,
            name: task.name,
            displayName: benchmark.name,
            mean: task.latency?.mean,
            p99: task.latency?.p99,
            samples: task.latency?.samplesCount,
          });
        }
      }
    }
  }
  return entries;
}
