import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("api", {
  criarAtendimento: (data: any) => ipcRenderer.invoke("atendimento:criar", data),
  listarAtendimentos: () => ipcRenderer.invoke("atendimento:listar"),
  exportarCsv: (ids?: string[]) => ipcRenderer.invoke("atendimento:exportarCsv", ids),
  exportarPdf: (ids?: string[]) => ipcRenderer.invoke("atendimento:exportarPdf", ids),
  excluir: (id: string) => ipcRenderer.invoke("atendimento:excluir", id),
  imprimir: (id: string) => ipcRenderer.invoke("atendimento:imprimir", id),
  selecionarAnexo: () => ipcRenderer.invoke("atendimento:selecionarAnexo"),
  confirmarAnexo: (id: string, src: string) => ipcRenderer.invoke("atendimento:confirmarAnexo", id, src),
  obterImagem: (id: string) => ipcRenderer.invoke("atendimento:imagem", id),
  novaSessao: (id: string) => ipcRenderer.invoke("atendimento:novaSessao", id),
  getPort: () => ipcRenderer.invoke("app:port"),
  getIps: () => ipcRenderer.invoke("app:ips"),
  nuvemStatus: () => ipcRenderer.invoke("nuvem:status"),
  nuvemConfigurar: (apiUrl: string, token: string) => ipcRenderer.invoke("nuvem:configurar", apiUrl, token),
  nuvemDesconectar: () => ipcRenderer.invoke("nuvem:desconectar"),
  nuvemSincronizar: () => ipcRenderer.invoke("nuvem:sincronizar"),
  onNuvem: (cb: (e: unknown) => void) => {
    const fn = (_: unknown, e: unknown) => cb(e);
    ipcRenderer.on("nuvem:estado", fn);
    return () => { ipcRenderer.removeListener("nuvem:estado", fn); };
  }
});
