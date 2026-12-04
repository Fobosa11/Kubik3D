const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kubikDesktop', {
  designs: {
    list: () => ipcRenderer.invoke('designs:list'),
    save: (payload) => ipcRenderer.invoke('designs:save', payload),
    read: (id) => ipcRenderer.invoke('designs:read', id),
    remove: (id) => ipcRenderer.invoke('designs:remove', id),
    openFolder: () => ipcRenderer.invoke('designs:open-folder'),
  },
});
