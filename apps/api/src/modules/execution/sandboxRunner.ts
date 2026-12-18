import { spawn, execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AllowedLanguage } from '@signalbench/contracts';

export type ExecutionVerdict =
  | 'PASSED'
  | 'WRONG_ANSWER'
  | 'TLE'
  | 'MLE'
  | 'RUNTIME_ERROR'
  | 'COMPILE_ERROR';

export interface SandboxTestInput {
  test_case_id: string;
  input_data: string;
  expected_output: string;
}

export interface SandboxCaseResult {
  test_case_id: string;
  verdict: ExecutionVerdict;
  stdout: string;
  stderr: string;
  execution_time_ms: number;
  memory_used_kb: number;
}

export interface SandboxRunRequest {
  language: AllowedLanguage;
  source_code: string;
  driver_code?: string;
  test_cases: SandboxTestInput[];
  time_limit_ms: number;
  memory_limit_kb: number;
}

export interface SandboxRunResult {
  compile_error?: string;
  results: SandboxCaseResult[];
}

export interface ICodeRunner {
  readonly mode: 'docker' | 'subprocess';
  execute(req: SandboxRunRequest): Promise<SandboxRunResult>;
}

const MAX_OUTPUT_BYTES = 262144; // 256 KB cap to prevent stdout flooding

function buildCombinedSource(
  language: AllowedLanguage,
  sourceCode: string,
  driverCode?: string
): string {
  if (!driverCode || !driverCode.trim()) {
    return sourceCode;
  }
  if (driverCode.includes('{{CANDIDATE_CODE}}')) {
    return driverCode.replace('{{CANDIDATE_CODE}}', sourceCode);
  }
  return `${sourceCode}\n\n${driverCode}`;
}

function normalizeOutput(raw: string): string {
  return raw.replace(/\r\n/g, '\n').trim();
}

interface SpawnExecResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  outputLimitExceeded: boolean;
  durationMs: number;
}

function runIsolatedProcess(
  command: string,
  args: string[],
  cwd: string,
  stdinData: string,
  timeoutMs: number
): Promise<SpawnExecResult> {
  return new Promise((resolve) => {
    const start = performance.now();
    // Strictly stripped environment: never expose app secrets, DB URIs, or JWT keys
    const safeEnv: Record<string, string> = {
      PATH: process.env.PATH ?? '',
      SystemRoot: process.env.SystemRoot ?? '',
      TEMP: cwd,
      TMP: cwd,
      HOME: cwd,
    };

    const child = spawn(command, args, {
      cwd,
      env: safeEnv,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    let totalBytes = 0;
    let settled = false;
    let timedOut = false;
    let outputLimitExceeded = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, Math.max(250, timeoutMs));

    const finish = (exitCode: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        stdout,
        stderr,
        exitCode,
        timedOut,
        outputLimitExceeded,
        durationMs: Math.round(performance.now() - start),
      });
    };

    child.stdout.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_OUTPUT_BYTES) {
        outputLimitExceeded = true;
        child.kill('SIGKILL');
        return;
      }
      stdout += chunk.toString('utf8');
    });

    child.stderr.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_OUTPUT_BYTES) {
        outputLimitExceeded = true;
        child.kill('SIGKILL');
        return;
      }
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      stderr += err.message;
      finish(1);
    });

    child.on('close', (code) => {
      finish(code);
    });

    try {
      child.stdin.write(stdinData);
      child.stdin.end();
    } catch {
      // Ignore broken pipe if process exited immediately
    }
  });
}

/**
 * Ephemeral subprocess sandbox runner for environments where Docker daemon is unavailable.
 * Runs candidate code strictly out-of-process in an isolated temp directory with stripped env,
 * wall-clock kill timeout, output cap, and guaranteed cleanup.
 */
export class SubprocessSandboxRunner implements ICodeRunner {
  public readonly mode = 'subprocess' as const;

  async execute(req: SandboxRunRequest): Promise<SandboxRunResult> {
    const workDir = await fs.mkdtemp(path.join(os.tmpdir(), `sb-exec-${crypto.randomUUID()}-`));
    try {
      const combined = buildCombinedSource(req.language, req.source_code, req.driver_code);

      if (req.language === 'typescript') {
        const filePath = path.join(workDir, 'solution.ts');
        await fs.writeFile(filePath, combined, 'utf8');

        // Syntax/type-strip preflight check via node --check (only works for JS; for TS, run directly and detect SyntaxError)
        const results: SandboxCaseResult[] = [];
        for (const tc of req.test_cases) {
          const execRes = await runIsolatedProcess(
            process.execPath,
            ['--no-warnings', filePath],
            workDir,
            tc.input_data,
            req.time_limit_ms
          );

          if (
            execRes.exitCode !== 0 &&
            (execRes.stderr.includes('SyntaxError') ||
              execRes.stderr.includes('ERR_INVALID_TYPESCRIPT_SYNTAX'))
          ) {
            return {
              compile_error: execRes.stderr.slice(0, 4000),
              results: req.test_cases.map((t) => ({
                test_case_id: t.test_case_id,
                verdict: 'COMPILE_ERROR',
                stdout: '',
                stderr: execRes.stderr.slice(0, 2000),
                execution_time_ms: execRes.durationMs,
                memory_used_kb: 0,
              })),
            };
          }

          results.push(this.evaluateExecResult(tc, execRes));
        }
        return { results };
      }

      if (req.language === 'python') {
        const filePath = path.join(workDir, 'solution.py');
        await fs.writeFile(filePath, combined, 'utf8');

        // Compile syntax check using py_compile
        const compileCheck = await runIsolatedProcess(
          'python',
          ['-m', 'py_compile', filePath],
          workDir,
          '',
          3000
        );
        if (compileCheck.exitCode !== 0) {
          const msg = (compileCheck.stderr || compileCheck.stdout || 'Python syntax error').slice(
            0,
            4000
          );
          return {
            compile_error: msg,
            results: req.test_cases.map((t) => ({
              test_case_id: t.test_case_id,
              verdict: 'COMPILE_ERROR',
              stdout: '',
              stderr: msg,
              execution_time_ms: compileCheck.durationMs,
              memory_used_kb: 0,
            })),
          };
        }

        const results: SandboxCaseResult[] = [];
        for (const tc of req.test_cases) {
          const execRes = await runIsolatedProcess(
            'python',
            ['-I', filePath], // -I isolates Python from user site-packages and env vars
            workDir,
            tc.input_data,
            req.time_limit_ms
          );
          results.push(this.evaluateExecResult(tc, execRes));
        }
        return { results };
      }

      // Compiled / external languages fallback (java, go, cpp)
      return await this.executeCompiledLanguage(req, combined, workDir);
    } finally {
      await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  private evaluateExecResult(tc: SandboxTestInput, execRes: SpawnExecResult): SandboxCaseResult {
    const actual = normalizeOutput(execRes.stdout);
    const expected = normalizeOutput(tc.expected_output);

    if (execRes.timedOut) {
      return {
        test_case_id: tc.test_case_id,
        verdict: 'TLE',
        stdout: actual.slice(0, 2000),
        stderr: 'Time Limit Exceeded',
        execution_time_ms: execRes.durationMs,
        memory_used_kb: 0,
      };
    }

    if (execRes.outputLimitExceeded) {
      return {
        test_case_id: tc.test_case_id,
        verdict: 'MLE',
        stdout: actual.slice(0, 2000),
        stderr: 'Output / Memory Limit Exceeded',
        execution_time_ms: execRes.durationMs,
        memory_used_kb: 262144,
      };
    }

    if (execRes.exitCode !== 0) {
      return {
        test_case_id: tc.test_case_id,
        verdict: 'RUNTIME_ERROR',
        stdout: actual.slice(0, 2000),
        stderr: (execRes.stderr || `Exited with code ${execRes.exitCode}`).slice(0, 2000),
        execution_time_ms: execRes.durationMs,
        memory_used_kb: 0,
      };
    }

    const passed = actual === expected;
    return {
      test_case_id: tc.test_case_id,
      verdict: passed ? 'PASSED' : 'WRONG_ANSWER',
      stdout: actual.slice(0, 4000),
      stderr: execRes.stderr.slice(0, 2000),
      execution_time_ms: execRes.durationMs,
      memory_used_kb: 16384,
    };
  }

  private async executeCompiledLanguage(
    req: SandboxRunRequest,
    combined: string,
    workDir: string
  ): Promise<SandboxRunResult> {
    let runCmd = '';
    let runArgs: string[] = [];

    if (req.language === 'go') {
      const filePath = path.join(workDir, 'main.go');
      const binPath = path.join(workDir, process.platform === 'win32' ? 'main.exe' : 'main');
      await fs.writeFile(filePath, combined, 'utf8');
      const build = await runIsolatedProcess('go', ['build', '-o', binPath, filePath], workDir, '', 10000);
      if (build.exitCode !== 0) {
        const msg = (build.stderr || 'Go compilation failed').slice(0, 4000);
        return {
          compile_error: msg,
          results: req.test_cases.map((t) => ({
            test_case_id: t.test_case_id,
            verdict: 'COMPILE_ERROR',
            stdout: '',
            stderr: msg,
            execution_time_ms: build.durationMs,
            memory_used_kb: 0,
          })),
        };
      }
      runCmd = binPath;
      runArgs = [];
    } else if (req.language === 'cpp') {
      const filePath = path.join(workDir, 'main.cpp');
      const binPath = path.join(workDir, process.platform === 'win32' ? 'main.exe' : 'main');
      await fs.writeFile(filePath, combined, 'utf8');
      const build = await runIsolatedProcess('g++', ['-O2', '-std=c++17', filePath, '-o', binPath], workDir, '', 10000);
      if (build.exitCode !== 0) {
        const msg = (build.stderr || 'C++ compilation failed').slice(0, 4000);
        return {
          compile_error: msg,
          results: req.test_cases.map((t) => ({
            test_case_id: t.test_case_id,
            verdict: 'COMPILE_ERROR',
            stdout: '',
            stderr: msg,
            execution_time_ms: build.durationMs,
            memory_used_kb: 0,
          })),
        };
      }
      runCmd = binPath;
      runArgs = [];
    } else if (req.language === 'java') {
      const filePath = path.join(workDir, 'Main.java');
      await fs.writeFile(filePath, combined, 'utf8');
      const build = await runIsolatedProcess('javac', [filePath], workDir, '', 10000);
      if (build.exitCode !== 0) {
        const msg = (build.stderr || 'Java compilation failed').slice(0, 4000);
        return {
          compile_error: msg,
          results: req.test_cases.map((t) => ({
            test_case_id: t.test_case_id,
            verdict: 'COMPILE_ERROR',
            stdout: '',
            stderr: msg,
            execution_time_ms: build.durationMs,
            memory_used_kb: 0,
          })),
        };
      }
      runCmd = 'java';
      runArgs = ['-Xmx256m', '-cp', workDir, 'Main'];
    }

    const results: SandboxCaseResult[] = [];
    for (const tc of req.test_cases) {
      const execRes = await runIsolatedProcess(runCmd, runArgs, workDir, tc.input_data, req.time_limit_ms);
      results.push(this.evaluateExecResult(tc, execRes));
    }
    return { results };
  }
}

/**
 * Docker container-isolated runner enforcing:
 * --network=none, --read-only, --cpus=0.5, --memory=256m, --pids-limit=64
 */
export class DockerSandboxRunner implements ICodeRunner {
  public readonly mode = 'docker' as const;

  private getImageAndCommand(language: AllowedLanguage): {
    image: string;
    fileName: string;
    cmd: string;
  } {
    switch (language) {
      case 'typescript':
        return {
          image: 'node:24-alpine',
          fileName: 'solution.ts',
          cmd: 'node --no-warnings /work/solution.ts',
        };
      case 'python':
        return {
          image: 'python:3.12-alpine',
          fileName: 'solution.py',
          cmd: 'python3 -I /work/solution.py',
        };
      case 'go':
        return {
          image: 'golang:1.23-alpine',
          fileName: 'main.go',
          cmd: 'go run /work/main.go',
        };
      case 'cpp':
        return {
          image: 'gcc:14',
          fileName: 'main.cpp',
          cmd: 'g++ -O2 -std=c++17 /work/main.cpp -o /tmp/a.out && /tmp/a.out',
        };
      case 'java':
        return {
          image: 'eclipse-temurin:21-jdk-alpine',
          fileName: 'Main.java',
          cmd: 'javac -d /tmp /work/Main.java && java -Xmx256m -cp /tmp Main',
        };
    }
  }

  async execute(req: SandboxRunRequest): Promise<SandboxRunResult> {
    const workDir = await fs.mkdtemp(path.join(os.tmpdir(), `sb-docker-${crypto.randomUUID()}-`));
    try {
      const spec = this.getImageAndCommand(req.language);
      const combined = buildCombinedSource(req.language, req.source_code, req.driver_code);
      await fs.writeFile(path.join(workDir, spec.fileName), combined, 'utf8');

      const results: SandboxCaseResult[] = [];
      for (const tc of req.test_cases) {
        const args = [
          'run',
          '--rm',
          '-i',
          '--network=none',
          '--read-only',
          '--tmpfs',
          '/tmp:rw,noexec,nosuid,size=64m',
          '--cpus=0.5',
          `--memory=${Math.max(64, Math.floor(req.memory_limit_kb / 1024))}m`,
          '--pids-limit=64',
          '-v',
          `${workDir}:/work:ro`,
          spec.image,
          'sh',
          '-c',
          spec.cmd,
        ];

        const execRes = await runIsolatedProcess(
          'docker',
          args,
          workDir,
          tc.input_data,
          req.time_limit_ms + 3000
        );

        const actual = normalizeOutput(execRes.stdout);
        const expected = normalizeOutput(tc.expected_output);

        if (execRes.timedOut) {
          results.push({
            test_case_id: tc.test_case_id,
            verdict: 'TLE',
            stdout: actual.slice(0, 2000),
            stderr: 'Time Limit Exceeded',
            execution_time_ms: execRes.durationMs,
            memory_used_kb: 0,
          });
        } else if (execRes.exitCode !== 0) {
          const isCompileErr =
            execRes.stderr.includes('SyntaxError') ||
            execRes.stderr.includes('error:') ||
            execRes.stderr.includes('javac');
          results.push({
            test_case_id: tc.test_case_id,
            verdict: isCompileErr ? 'COMPILE_ERROR' : 'RUNTIME_ERROR',
            stdout: actual.slice(0, 2000),
            stderr: execRes.stderr.slice(0, 2000),
            execution_time_ms: execRes.durationMs,
            memory_used_kb: 0,
          });
        } else {
          results.push({
            test_case_id: tc.test_case_id,
            verdict: actual === expected ? 'PASSED' : 'WRONG_ANSWER',
            stdout: actual.slice(0, 4000),
            stderr: execRes.stderr.slice(0, 2000),
            execution_time_ms: execRes.durationMs,
            memory_used_kb: 32768,
          });
        }
      }

      return { results };
    } finally {
      await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

export async function isDockerAvailable(): Promise<boolean> {
  return new Promise((resolve) => {
    execFile('docker', ['info', '--format', '{{.ServerVersion}}'], { timeout: 2000 }, (err) => {
      resolve(!err);
    });
  });
}

export async function createCodeRunner(
  mode: 'auto' | 'docker' | 'subprocess' = 'auto'
): Promise<ICodeRunner> {
  if (mode === 'subprocess') {
    return new SubprocessSandboxRunner();
  }
  if (mode === 'docker') {
    return new DockerSandboxRunner();
  }
  const dockerOk = await isDockerAvailable();
  return dockerOk ? new DockerSandboxRunner() : new SubprocessSandboxRunner();
}
