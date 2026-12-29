using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace NexoInformatica
{
    internal static class JobObjectHelper
    {
        private const int JobObjectExtendedLimitInformation = 9;
        private const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x2000;

        [StructLayout(LayoutKind.Sequential)]
        private struct IO_COUNTERS
        {
            public ulong ReadOperationCount;
            public ulong WriteOperationCount;
            public ulong OtherOperationCount;
            public ulong ReadTransferCount;
            public ulong WriteTransferCount;
            public ulong OtherTransferCount;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct JOBOBJECT_BASIC_LIMIT_INFORMATION
        {
            public long PerProcessUserTimeLimit;
            public long PerJobUserTimeLimit;
            public uint LimitFlags;
            public UIntPtr MinimumWorkingSetSize;
            public UIntPtr MaximumWorkingSetSize;
            public uint ActiveProcessLimit;
            public UIntPtr Affinity;
            public uint PriorityClass;
            public uint SchedulingClass;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
        {
            public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
            public IO_COUNTERS IoInfo;
            public UIntPtr ProcessMemoryLimit;
            public UIntPtr JobMemoryLimit;
            public UIntPtr PeakProcessMemoryUsed;
            public UIntPtr PeakJobMemoryUsed;
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr CreateJobObject(IntPtr lpJobAttributes, string lpName);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool SetInformationJobObject(IntPtr hJob, int infoType, IntPtr lpJobObjectInfo, uint cbJobObjectInfoLength);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool AssignProcessToJobObject(IntPtr hJob, IntPtr hProcess);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool CloseHandle(IntPtr hObject);

        public static IntPtr CriarJobComEncerramentoAutomatico()
        {
            IntPtr job = CreateJobObject(IntPtr.Zero, null);
            if (job == IntPtr.Zero) return IntPtr.Zero;

            var info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;

            int tamanho = Marshal.SizeOf(typeof(JOBOBJECT_EXTENDED_LIMIT_INFORMATION));
            IntPtr ptr = Marshal.AllocHGlobal(tamanho);
            try
            {
                Marshal.StructureToPtr(info, ptr, false);
                if (!SetInformationJobObject(job, JobObjectExtendedLimitInformation, ptr, (uint)tamanho))
                {
                    CloseHandle(job);
                    return IntPtr.Zero;
                }
            }
            finally
            {
                Marshal.FreeHGlobal(ptr);
            }
            return job;
        }

        public static void AssociarProcesso(IntPtr job, Process processo)
        {
            if (job != IntPtr.Zero && processo != null && !processo.HasExited)
            {
                AssignProcessToJobObject(job, processo.Handle);
            }
        }

        public static void FecharJob(IntPtr job)
        {
            if (job != IntPtr.Zero)
            {
                CloseHandle(job);
            }
        }
    }

    internal sealed class JanelaNexo : Form
    {
        private readonly string url;
        private readonly Action aoEncerrar;
        private readonly Label lblStatus;

        public JanelaNexo(string urlServidor, int porta, int pidPhp, Action aoEncerrarCallback)
        {
            url = urlServidor;
            aoEncerrar = aoEncerrarCallback;

            Text = "Nexo Informática — Servidor Local";
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(460, 235);
            BackColor = Color.FromArgb(245, 248, 250);
            Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);

            var cabecalho = new Panel
            {
                Dock = DockStyle.Top,
                Height = 62,
                BackColor = Color.FromArgb(16, 35, 56),
                Padding = new Padding(18, 12, 18, 10)
            };

            var titulo = new Label
            {
                Text = "Nexo Informática",
                ForeColor = Color.FromArgb(130, 239, 202),
                Font = new Font("Segoe UI", 13f, FontStyle.Bold),
                AutoSize = true,
                Location = new Point(18, 10)
            };

            var subtitulo = new Label
            {
                Text = "Demonstração acadêmica local · PHP portátil",
                ForeColor = Color.FromArgb(215, 228, 238),
                Font = new Font("Segoe UI", 8.5f, FontStyle.Regular),
                AutoSize = true,
                Location = new Point(19, 36)
            };

            cabecalho.Controls.Add(titulo);
            cabecalho.Controls.Add(subtitulo);

            lblStatus = new Label
            {
                Text = string.Format("Servidor local ativo em {0}\r\nPorta: {1} · Processo PHP (PID {2}) restrito a 127.0.0.1.", url, porta, pidPhp),
                ForeColor = Color.FromArgb(16, 35, 56),
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                AutoSize = false,
                Size = new Size(424, 42),
                Location = new Point(18, 76)
            };

            var lblInfo = new Label
            {
                Text = "A loja local usa o catálogo JSON de demonstração, sem cobranças reais e sem conexão com banco externo.\r\nFeche esta janela ou clique em Encerrar aplicação para desligar o servidor.",
                ForeColor = Color.FromArgb(62, 79, 96),
                AutoSize = false,
                Size = new Size(424, 54),
                Location = new Point(18, 120)
            };

            var btnAbrir = new Button
            {
                Text = "Abrir no navegador",
                BackColor = Color.FromArgb(0, 105, 85),
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat,
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                Size = new Size(198, 38),
                Location = new Point(18, 182),
                Cursor = Cursors.Hand
            };
            btnAbrir.FlatAppearance.BorderSize = 0;
            btnAbrir.Click += (s, e) => Program.AbrirNavegador(url);

            var btnEncerrar = new Button
            {
                Text = "Encerrar aplicação",
                BackColor = Color.White,
                ForeColor = Color.FromArgb(16, 35, 56),
                FlatStyle = FlatStyle.Flat,
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                Size = new Size(198, 38),
                Location = new Point(244, 182),
                Cursor = Cursors.Hand
            };
            btnEncerrar.FlatAppearance.BorderColor = Color.FromArgb(180, 196, 208);
            btnEncerrar.Click += (s, e) => Close();

            Controls.Add(cabecalho);
            Controls.Add(lblStatus);
            Controls.Add(lblInfo);
            Controls.Add(btnAbrir);
            Controls.Add(btnEncerrar);

            FormClosed += (s, e) => aoEncerrar();
        }
    }

    internal static class Program
    {
        private static Process phpProcesso;
        private static IntPtr jobHandle = IntPtr.Zero;
        private static readonly object travaEncerramento = new object();
        private static bool encerrado;

        [STAThread]
        private static int Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            bool semNavegador = false;
            int portaPreferencial = 8080;
            string arquivoInfo = null;

            foreach (string arg in args)
            {
                if (string.Equals(arg, "--sem-navegador", StringComparison.OrdinalIgnoreCase))
                {
                    semNavegador = true;
                }
                else if (arg.StartsWith("--porta=", StringComparison.OrdinalIgnoreCase))
                {
                    int p;
                    if (int.TryParse(arg.Substring(8), out p) && p >= 1024 && p <= 65535)
                    {
                        portaPreferencial = p;
                    }
                }
                else if (arg.StartsWith("--arquivo-info=", StringComparison.OrdinalIgnoreCase))
                {
                    arquivoInfo = arg.Substring(15).Trim('"');
                }
            }

            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string phpExe = Path.Combine(baseDir, "php", "php.exe");
            string phpIni = Path.Combine(baseDir, "php", "php.ini");
            string publicDir = Path.Combine(baseDir, "public");

            if (!File.Exists(phpExe) || !Directory.Exists(publicDir))
            {
                MostrarErro(
                    "Arquivos da aplicação não encontrados.\r\n\r\n" +
                    "Extraia completamente a pasta do arquivo ZIP antes de executar NexoInformatica.exe.\r\n\r\n" +
                    "Esperado:\r\n- " + phpExe + "\r\n- " + publicDir,
                    semNavegador
                );
                return 1;
            }

            int porta = EncontrarPortaLivre(portaPreferencial);
            if (porta <= 0)
            {
                MostrarErro("Não foi possível localizar uma porta local disponível em 127.0.0.1.", semNavegador);
                return 1;
            }

            string url = string.Format("http://127.0.0.1:{0}/", porta);
            var erroPhp = new StringBuilder();

            try
            {
                var argumentos = new StringBuilder();
                if (File.Exists(phpIni))
                {
                    argumentos.Append("-c ").Append(CitarArgumento(phpIni)).Append(' ');
                }
                argumentos.Append("-S 127.0.0.1:").Append(porta)
                          .Append(" -t ").Append(CitarArgumento(publicDir));

                var psi = new ProcessStartInfo
                {
                    FileName = phpExe,
                    Arguments = argumentos.ToString(),
                    WorkingDirectory = baseDir,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardError = true,
                    RedirectStandardOutput = true,
                    StandardErrorEncoding = Encoding.UTF8,
                    StandardOutputEncoding = Encoding.UTF8
                };

                // Garante execução 100% local com catálogo JSON, sem herdar credenciais ou banco externo da máquina.
                string[] varsBloqueadas = {
                    "DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD",
                    "DB_SSL", "DB_SSL_CA", "DB_SSL_VERIFY", "RENDER"
                };
                foreach (string v in varsBloqueadas)
                {
                    if (psi.EnvironmentVariables.ContainsKey(v))
                    {
                        psi.EnvironmentVariables.Remove(v);
                    }
                }
                psi.EnvironmentVariables["APP_ENV"] = "local";

                jobHandle = JobObjectHelper.CriarJobComEncerramentoAutomatico();

                phpProcesso = new Process { StartInfo = psi };
                phpProcesso.ErrorDataReceived += (s, e) =>
                {
                    if (!string.IsNullOrEmpty(e.Data) && erroPhp.Length < 1024)
                    {
                        erroPhp.AppendLine(e.Data);
                    }
                };

                if (!phpProcesso.Start())
                {
                    MostrarErro("Não foi possível iniciar o servidor PHP portátil.", semNavegador);
                    return 1;
                }

                JobObjectHelper.AssociarProcesso(jobHandle, phpProcesso);
                phpProcesso.BeginErrorReadLine();
                phpProcesso.BeginOutputReadLine();

                if (!AguardarServidorDisponivel(url, 10000))
                {
                    string detalhe = phpProcesso.HasExited
                        ? string.Format(
                            "O processo PHP encerrou inesperadamente (código {0}).\r\n" +
                            "Se o Windows indicar falta da DLL VCRUNTIME140.dll, instale o pacote gratuito Microsoft Visual C++ Redistributable (x64).",
                            phpProcesso.ExitCode)
                        : "O servidor local não respondeu dentro do tempo limite.";

                    if (erroPhp.Length > 0)
                    {
                        detalhe += "\r\n\r\nDetalhes:\r\n" + erroPhp.ToString().Trim();
                    }

                    EncerrarServidor();
                    MostrarErro(detalhe, semNavegador);
                    return 1;
                }

                if (!string.IsNullOrEmpty(arquivoInfo))
                {
                    File.WriteAllText(
                        arquivoInfo,
                        string.Format("URL={0}\nPORTA={1}\nPID_PHP={2}\nPID_LAUNCHER={3}\n", url, porta, phpProcesso.Id, Process.GetCurrentProcess().Id),
                        Encoding.UTF8
                    );
                }

                if (!semNavegador)
                {
                    AbrirNavegador(url);
                }

                AppDomain.CurrentDomain.ProcessExit += (s, e) => EncerrarServidor();
                using (var janela = new JanelaNexo(url, porta, phpProcesso.Id, EncerrarServidor))
                {
                    Application.Run(janela);
                }

                EncerrarServidor();
                return 0;
            }
            catch (Exception ex)
            {
                EncerrarServidor();
                MostrarErro("Erro ao iniciar a Nexo Informática:\r\n" + ex.Message, semNavegador);
                return 1;
            }
        }

        private static string CitarArgumento(string valor)
        {
            if (string.IsNullOrEmpty(valor)) return "\"\"";
            return "\"" + valor.Replace("\"", "\\\"") + "\"";
        }

        private static bool PortaDisponivel(int porta)
        {
            TcpListener listener = null;
            try
            {
                listener = new TcpListener(IPAddress.Loopback, porta);
                listener.Start();
                return true;
            }
            catch (SocketException)
            {
                return false;
            }
            finally
            {
                if (listener != null) listener.Stop();
            }
        }

        private static int EncontrarPortaLivre(int portaPreferencial)
        {
            var candidatas = new List<int>();
            for (int p = portaPreferencial; p < Math.Min(65535, portaPreferencial + 20); p++)
            {
                candidatas.Add(p);
            }
            foreach (int porta in candidatas)
            {
                if (PortaDisponivel(porta)) return porta;
            }

            TcpListener efemero = null;
            try
            {
                efemero = new TcpListener(IPAddress.Loopback, 0);
                efemero.Start();
                return ((IPEndPoint)efemero.LocalEndpoint).Port;
            }
            catch
            {
                return -1;
            }
            finally
            {
                if (efemero != null) efemero.Stop();
            }
        }

        private static bool AguardarServidorDisponivel(string url, int timeoutMs)
        {
            var cronometro = Stopwatch.StartNew();
            while (cronometro.ElapsedMilliseconds < timeoutMs)
            {
                if (phpProcesso == null || phpProcesso.HasExited)
                {
                    return false;
                }
                try
                {
                    var req = (HttpWebRequest)WebRequest.Create(url);
                    req.Method = "GET";
                    req.Timeout = 500;
                    req.ReadWriteTimeout = 500;
                    req.Proxy = null;
                    using (var resp = (HttpWebResponse)req.GetResponse())
                    {
                        if ((int)resp.StatusCode >= 200 && (int)resp.StatusCode < 500)
                        {
                            return true;
                        }
                    }
                }
                catch (WebException)
                {
                    // Ainda inicializando
                }
                Thread.Sleep(120);
            }
            return false;
        }

        internal static void AbrirNavegador(string url)
        {
            try
            {
                Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
            }
            catch
            {
                // Ignora se nenhum navegador padrão estiver associado
            }
        }

        private static void EncerrarServidor()
        {
            lock (travaEncerramento)
            {
                if (encerrado) return;
                encerrado = true;

                try
                {
                    if (phpProcesso != null && !phpProcesso.HasExited)
                    {
                        phpProcesso.Kill();
                        phpProcesso.WaitForExit(3000);
                    }
                }
                catch
                {
                    // Processo já encerrado
                }
                finally
                {
                    if (phpProcesso != null)
                    {
                        phpProcesso.Dispose();
                        phpProcesso = null;
                    }
                    JobObjectHelper.FecharJob(jobHandle);
                    jobHandle = IntPtr.Zero;
                }
            }
        }

        private static void MostrarErro(string mensagem, bool modoSilencioso)
        {
            if (modoSilencioso)
            {
                Console.Error.WriteLine(mensagem);
                return;
            }
            MessageBox.Show(mensagem, "Nexo Informática", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}
