class DiplomasEditor {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        this.backgroundImage = null;
        this.elements = [];
        this.selectedElement = null;
        this.isDragging = false;
        this.dragOffset = { x: 0, y: 0 };
        this.canvasScale = 1;
        this.containerWidth = 0;
        this.containerHeight = 0;
        
        // Dimensiones estándar de diploma (A4)
        this.DIPLOMA_WIDTH = 1000;
        this.DIPLOMA_HEIGHT = 700;
        
        // Fuentes disponibles
        this.availableFonts = [
            'Arial', 'Georgia', 'Times New Roman', 'Courier New',
            'Verdana', 'Impact', 'Comic Sans MS', 'Trebuchet MS'
        ];
        
        // Campos disponibles
        this.availableFields = [
            { id: 'nombre', label: 'Nombre', preview: 'John Doe' },
            { id: 'tiempo', label: 'Tiempo', preview: '01:23:45' },
            { id: 'posGeneral', label: 'Posición', preview: '1' },
            { id: 'posCategoria', label: 'Posición Categoría', preview: '1' },
            { id: 'categoria', label: 'Categoría', preview: 'Master' },
            { id: 'distancia', label: 'Distancia', preview: '42.2 km' },
            { id: 'evento', label: 'Evento', preview: 'Maratón 2026' },
            { id: 'fecha', label: 'Fecha', preview: '04/05/2026' }
        ];
        
        // MVP: Columnas CSV disponibles
        this.availableColumns = [];
        this.availableColumnsMap = {};
    }
    
    // MVP: Recibir columnas disponibles del CSV
    setAvailableColumns(columns) {
        this.availableColumns = Array.from(new Set((columns || []).map(col => String(col || '').trim()).filter(Boolean)));
        this.availableColumnsMap = {};
        this.availableColumns.forEach(col => {
            this.availableColumnsMap[col] = true;
        });
        console.log('DiplomasEditor: Columnas disponibles:', this.availableColumns);
    }

    init(containerId, config) {
        const container = document.getElementById(containerId);
        if (!container) {
            console.error('Contenedor no encontrado:', containerId);
            return;
        }

        this.container = container;
        window.diplomasEditorInstance = this;
        this.createUI(config);
        this.setupEventListeners();
    }

    escapeHtml(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    clamp(value, min, max) {
        const number = Number(value);
        if (!Number.isFinite(number)) return min;
        return Math.max(min, Math.min(number, max));
    }

    createElementInstanceId(fieldId) {
        const taken = {};
        this.elements.forEach(el => {
            if (el && el.id) taken[el.id] = true;
        });
        if (!taken[fieldId]) return fieldId;

        let index = 2;
        let candidate = `${fieldId}_${index}`;
        while (taken[candidate]) {
            index += 1;
            candidate = `${fieldId}_${index}`;
        }
        return candidate;
    }

    normalizeElement(element) {
        const el = Object.assign({}, element || {});
        const rawX = Number(el.x);
        const rawY = Number(el.y);
        const usesAbsoluteCoords = rawX > 100 || rawY > 100;

        el.id = el.id || this.createElementInstanceId(el.fieldId || 'campo');
        el.fieldId = el.fieldId || el.id;
        el.font = el.font || 'Arial';
        el.size = Number(el.size) || 24;
        el.color = el.color || '#000000';
        el.align = el.align || 'center';
        el.x = usesAbsoluteCoords
            ? this.clamp((Number.isFinite(rawX) ? rawX : this.DIPLOMA_WIDTH / 2) / this.DIPLOMA_WIDTH * 100, 0, 100)
            : this.clamp(Number.isFinite(rawX) ? rawX : 50, 0, 100);
        el.y = usesAbsoluteCoords
            ? this.clamp((Number.isFinite(rawY) ? rawY : this.DIPLOMA_HEIGHT / 2) / this.DIPLOMA_HEIGHT * 100, 0, 100)
            : this.clamp(Number.isFinite(rawY) ? rawY : 50, 0, 100);

        return el;
    }

    renderColumnOptions() {
        return this.availableColumns
            .map(col => `<option value="${this.escapeHtml(col)}">${this.escapeHtml(col)}</option>`)
            .join('');
    }

    getCanvasPointFromEvent(event) {
        const rect = this.canvas.getBoundingClientRect();
        const scaleX = rect.width ? this.canvas.width / rect.width : 1;
        const scaleY = rect.height ? this.canvas.height / rect.height : 1;
        const canvasX = (event.clientX - rect.left) * scaleX;
        const canvasY = (event.clientY - rect.top) * scaleY;
        return {
            x: canvasX,
            y: canvasY,
            percentX: this.clamp((canvasX / this.canvas.width) * 100, 0, 100),
            percentY: this.clamp((canvasY / this.canvas.height) * 100, 0, 100)
        };
    }

    getElementCanvasPosition(element) {
        return {
            x: (Number(element.x) / 100) * this.canvas.width,
            y: (Number(element.y) / 100) * this.canvas.height
        };
    }

    getDrawFontSize(element) {
        const scale = this.canvas.width / this.DIPLOMA_WIDTH;
        return Math.max(8, (Number(element.size) || 24) * scale);
    }

    createUI(config) {
        config = config || {};
        
        this.container.innerHTML = `
            <div class="diplomasEditorWrapper h-screen flex gap-4 p-6 bg-gray-50 dark:bg-dark">
                <!-- Panel izquierdo: Herramientas -->
                <div class="w-80 overflow-y-auto space-y-6">
                    <!-- Carga de imagen -->
                    <div class="bg-white dark:bg-card rounded-2xl p-4 border border-gray-200 dark:border-gray-700">
                        <p class="text-xs font-bold uppercase text-gray-500 mb-3">Plantilla de fondo</p>
                        <input type="text" id="diploma-bg-url" class="w-full bg-gray-50 dark:bg-dark border border-gray-300 dark:border-gray-700 rounded-xl px-3 py-2 text-sm mb-3" placeholder="URL de la imagen">
                        <button id="diploma-bg-load" class="w-full bg-brand text-dark px-3 py-2 rounded-xl text-sm font-black">
                            <i class="fa-solid fa-image mr-2"></i> Cargar
                        </button>
                    </div>

                    <!-- Campos disponibles -->
                    <div class="bg-white dark:bg-card rounded-2xl p-4 border border-gray-200 dark:border-gray-700">
                        <p class="text-xs font-bold uppercase text-gray-500 mb-3">Campos disponibles</p>
                        <div class="space-y-2" id="diploma-fields-container">
                            ${this.availableFields.map(field => `
                                <div class="diploma-field-item bg-gray-50 dark:bg-dark p-3 rounded-lg border border-gray-200 dark:border-gray-700 cursor-move hover:border-brand transition" draggable="true" data-field="${field.id}">
                                    <p class="font-bold text-sm">${field.label}</p>
                                    <p class="text-xs text-gray-500">"${field.preview}"</p>
                                </div>
                            `).join('')}
                        </div>
                    </div>

                    <!-- Configuración del elemento seleccionado -->
                    <div id="diploma-element-config" class="bg-white dark:bg-card rounded-2xl p-4 border border-gray-200 dark:border-gray-700 hidden">
                        <p class="text-xs font-bold uppercase text-gray-500 mb-3">Configuración</p>
                        <div class="space-y-3">
                            <div>
                                <label class="block text-xs font-bold mb-1">
                                    Columna CSV <span class="text-red-500">*</span>
                                </label>
                                <select id="diploma-elem-csv-column" class="w-full bg-gray-50 dark:bg-dark border border-gray-300 dark:border-gray-700 rounded-lg px-2 py-2 text-sm">
                                    <option value="">← Selecciona columna (REQUERIDO)</option>
                                    ${this.renderColumnOptions()}
                                </select>
                                <p id="diploma-elem-csv-validation" class="text-xs text-red-500 mt-1 hidden">
                                    Campo requerido para guardar
                                </p>
                            </div>
                            <div>
                                <label class="block text-xs font-bold mb-1">Fuente</label>
                                <select id="diploma-elem-font" class="w-full bg-gray-50 dark:bg-dark border border-gray-300 dark:border-gray-700 rounded-lg px-2 py-2 text-sm">
                                    ${this.availableFonts.map(f => `<option value="${f}">${f}</option>`).join('')}
                                </select>
                            </div>
                            <div>
                                <label class="block text-xs font-bold mb-1">Tamaño (px)</label>
                                <input type="number" id="diploma-elem-size" class="w-full bg-gray-50 dark:bg-dark border border-gray-300 dark:border-gray-700 rounded-lg px-2 py-2 text-sm" min="8" max="100" value="24">
                            </div>
                            <div>
                                <label class="block text-xs font-bold mb-1">Color</label>
                                <input type="color" id="diploma-elem-color" class="w-full h-10 rounded-lg border border-gray-300 dark:border-gray-700" value="#000000">
                            </div>
                            <div>
                                <label class="block text-xs font-bold mb-1">Alineación</label>
                                <div class="flex gap-2">
                                    <button class="diploma-align-btn flex-1 bg-gray-100 dark:bg-dark p-2 rounded-lg text-sm font-bold" data-align="left">
                                        <i class="fa-solid fa-align-left"></i>
                                    </button>
                                    <button class="diploma-align-btn flex-1 bg-gray-100 dark:bg-dark p-2 rounded-lg text-sm font-bold" data-align="center">
                                        <i class="fa-solid fa-align-center"></i>
                                    </button>
                                    <button class="diploma-align-btn flex-1 bg-gray-100 dark:bg-dark p-2 rounded-lg text-sm font-bold" data-align="right">
                                        <i class="fa-solid fa-align-right"></i>
                                    </button>
                                </div>
                            </div>
                            <button id="diploma-elem-delete" class="w-full bg-red-50 dark:bg-red-500/10 text-red-500 px-3 py-2 rounded-lg text-sm font-bold border border-red-200 dark:border-red-500/20">
                                <i class="fa-solid fa-trash-can mr-2"></i> Eliminar
                            </button>
                        </div>
                    </div>

                    <!-- Opciones generales -->
                    <div class="bg-white dark:bg-card rounded-2xl p-4 border border-gray-200 dark:border-gray-700">
                        <p class="text-xs font-bold uppercase text-gray-500 mb-3">Opciones</p>
                        <div class="space-y-2">
                            <input type="text" id="diploma-footer-text" class="w-full bg-gray-50 dark:bg-dark border border-gray-300 dark:border-gray-700 rounded-lg px-3 py-2 text-sm" placeholder="Texto pie (opcional)">
                            <button id="diploma-clear-all" class="w-full bg-gray-100 dark:bg-gray-800 px-3 py-2 rounded-lg text-sm font-bold">
                                <i class="fa-solid fa-redo mr-2"></i> Limpiar todo
                            </button>
                        </div>
                    </div>
                </div>

                <!-- Panel central: Canvas -->
                <div class="flex-1 flex flex-col">
                    <div id="diplomasCanvasContainer" class="flex-1 bg-white dark:bg-card rounded-2xl border-2 border-dashed border-gray-300 dark:border-gray-700 overflow-auto flex items-center justify-center relative">
                        <canvas id="diplomasCanvas" class="bg-gray-100 dark:bg-gray-800"></canvas>
                    </div>
                </div>

                <!-- Panel derecho: Preview y opciones -->
                <div class="w-64 overflow-y-auto space-y-4">
                    <div class="bg-white dark:bg-card rounded-2xl p-4 border border-gray-200 dark:border-gray-700">
                        <p class="text-xs font-bold uppercase text-gray-500 mb-3">Elementos en el diploma</p>
                        <div id="diploma-elements-list" class="space-y-2 max-h-64 overflow-y-auto">
                            <p class="text-gray-400 text-sm">Arrastra campos para agregar elementos</p>
                        </div>
                    </div>

                    <div class="bg-white dark:bg-card rounded-2xl p-4 border border-gray-200 dark:border-gray-700">
                        <p class="text-xs font-bold uppercase text-gray-500 mb-3">Acciones</p>
                        <div class="space-y-2">
                            <button id="diploma-save-config" class="w-full bg-brand text-dark px-3 py-2 rounded-xl text-sm font-black">
                                <i class="fa-solid fa-floppy-disk mr-2"></i> Guardar
                            </button>
                            <button id="diploma-export-json" class="w-full bg-gray-100 dark:bg-gray-800 px-3 py-2 rounded-xl text-sm font-black">
                                <i class="fa-solid fa-download mr-2"></i> Exportar
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `;

        this.canvas = document.getElementById('diplomasCanvas');
        this.ctx = this.canvas.getContext('2d');
        this.resizeCanvas();
        
        if (Array.isArray(config.elements)) {
            this.elements = config.elements.map(element => this.normalizeElement(element));
            this.updateElementsList();
        }
        if (config.backgroundUrl) {
            document.getElementById('diploma-bg-url').value = config.backgroundUrl;
            this.loadBackgroundImage(config.backgroundUrl);
        }
        if (config.footerText) {
            document.getElementById('diploma-footer-text').value = config.footerText;
        }
        
        this.redraw();
    }

    setupEventListeners() {
        // ===== CORRECCIÓN 1: Drag & Drop =====
        // Eventos directamente en los elementos arrastrables, NO en document
        const fieldItems = document.querySelectorAll('.diploma-field-item');
        fieldItems.forEach(item => {
            item.addEventListener('dragstart', (e) => {
                e.dataTransfer.effectAllowed = 'copy';
                e.dataTransfer.setData('fieldId', item.dataset.field);
                item.style.opacity = '0.5';
            });
            item.addEventListener('dragend', () => {
                item.style.opacity = '1';
            });
        });

        // Canvas container para drop (NO el canvas directamente)
        const canvasContainer = document.getElementById('diplomasCanvasContainer');
        canvasContainer.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            canvasContainer.style.borderColor = '#00CFFF';
        });
        canvasContainer.addEventListener('dragleave', () => {
            canvasContainer.style.borderColor = '';
        });
        canvasContainer.addEventListener('drop', (e) => {
            e.preventDefault();
            canvasContainer.style.borderColor = '';
            
            const fieldId = e.dataTransfer.getData('fieldId');
            if (!fieldId) return;
            
            const field = this.availableFields.find(f => f.id === fieldId);
            if (!field) return;

            const point = this.getCanvasPointFromEvent(e);

            const element = {
                id: this.createElementInstanceId(fieldId),
                fieldId: fieldId,
                label: field.label,
                font: 'Arial',
                x: point.percentX,
                y: point.percentY,
                size: 24,
                color: '#000000',
                align: 'center'
            };

            this.elements.push(element);
            this.selectedElement = element;
            this.showElementConfig(element);
            this.updateElementsList();
            this.redraw();
        });

        // Canvas mouse events
        this.canvas.addEventListener('mousedown', (e) => this.handleCanvasMouseDown(e));
        document.addEventListener('mousemove', (e) => this.handleCanvasMouseMove(e));
        document.addEventListener('mouseup', (e) => this.handleCanvasMouseUp(e));

        // Botones
        document.getElementById('diploma-bg-load').addEventListener('click', () => {
            const url = document.getElementById('diploma-bg-url').value;
            if (url) this.loadBackgroundImage(url);
        });

        // ===== CORRECCIÓN 2: Fuente =====
        document.getElementById('diploma-elem-font').addEventListener('change', (e) => {
            if (this.selectedElement) {
                this.selectedElement.font = e.target.value;
                this.redraw();
            }
        });

        // MVP: Listener para CSV Column
        const csvColumnSelect = document.getElementById('diploma-elem-csv-column');
        if (csvColumnSelect) {
            csvColumnSelect.addEventListener('change', (e) => {
                if (this.selectedElement) {
                    this.selectedElement.csvColumn = e.target.value;
                    console.log('csvColumn actualizado:', this.selectedElement.csvColumn);
                    this.updateElementsList();
                    this.redraw();
                }
            });
        }

        document.getElementById('diploma-elem-size').addEventListener('change', (e) => {
            if (this.selectedElement) {
                this.selectedElement.size = parseInt(e.target.value);
                this.redraw();
            }
        });

        // ===== CORRECCIÓN 3: Color con input (respuesta inmediata) =====
        document.getElementById('diploma-elem-color').addEventListener('input', (e) => {
            if (this.selectedElement) {
                this.selectedElement.color = e.target.value;
                this.redraw();
            }
        });

        document.querySelectorAll('.diploma-align-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                if (this.selectedElement) {
                    this.selectedElement.align = e.target.closest('.diploma-align-btn').dataset.align;
                    this.redraw();
                }
            });
        });

        document.getElementById('diploma-elem-delete').addEventListener('click', () => {
            if (this.selectedElement) {
                this.elements = this.elements.filter(el => el !== this.selectedElement);
                this.selectedElement = null;
                this.updateElementsList();
                this.hideElementConfig();
                this.redraw();
            }
        });

        document.getElementById('diploma-clear-all').addEventListener('click', () => {
            const clearAll = () => {
                this.elements = [];
                this.selectedElement = null;
                this.updateElementsList();
                this.hideElementConfig();
                this.redraw();
            };

            if (window.showConfirm) {
                window.showConfirm({
                    type: 'warning',
                    title: 'Limpiar diploma',
                    message: 'Eliminar todos los elementos del diploma?',
                    confirmText: 'Eliminar',
                    cancelText: 'Cancelar'
                }).then(confirmed => {
                    if (confirmed) clearAll();
                });
                return;
            }

            clearAll();
        });

        document.getElementById('diploma-save-config').addEventListener('click', () => {
            this.saveConfiguration();
        });

        document.getElementById('diploma-export-json').addEventListener('click', () => {
            this.exportConfiguration();
        });
    }

    handleCanvasMouseDown(e) {
        const point = this.getCanvasPointFromEvent(e);

        for (let i = this.elements.length - 1; i >= 0; i--) {
            const el = this.elements[i];
            const bounds = this.getElementBounds(el);
            
            if (point.x >= bounds.x && point.x <= bounds.x + bounds.width &&
                point.y >= bounds.y && point.y <= bounds.y + bounds.height) {
                
                this.selectedElement = el;
                this.isDragging = true;
                this.dragOffset = {
                    x: point.percentX - el.x,
                    y: point.percentY - el.y
                };
                this.showElementConfig(el);
                this.updateElementsList();
                this.redraw();
                return;
            }
        }

        this.selectedElement = null;
        this.hideElementConfig();
        this.updateElementsList();
        this.redraw();
    }

    handleCanvasMouseMove(e) {
        if (!this.isDragging || !this.selectedElement) return;

        const point = this.getCanvasPointFromEvent(e);

        this.selectedElement.x = this.clamp(point.percentX - this.dragOffset.x, 0, 100);
        this.selectedElement.y = this.clamp(point.percentY - this.dragOffset.y, 0, 100);

        this.redraw();
    }

    handleCanvasMouseUp(e) {
        this.isDragging = false;
    }

    loadBackgroundImage(url) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            this.backgroundImage = img;
            this.redraw();
        };
        img.onerror = () => {
            if (window.showToast) {
                window.showToast({
                    type: 'error',
                    title: 'Error',
                    message: 'No se pudo cargar la imagen. Verifica la URL.',
                    duration: 5000
                });
            } else {
                console.error('No se pudo cargar la imagen. Verifica la URL.');
            }
        };
        img.src = url;
    }

    resizeCanvas() {
        const container = this.canvas.parentElement;
        const maxWidth = container.clientWidth - 20;
        const maxHeight = container.clientHeight - 20;

        const aspect = this.DIPLOMA_WIDTH / this.DIPLOMA_HEIGHT;
        
        let width = maxWidth;
        let height = width / aspect;

        if (height > maxHeight) {
            height = maxHeight;
            width = height * aspect;
        }

        this.canvasScale = width / this.DIPLOMA_WIDTH;
        this.canvas.width = width;
        this.canvas.height = height;

        this.redraw();
    }

    getElementBounds(element) {
        // ===== CORRECCIÓN: Usar la fuente del elemento =====
        const position = this.getElementCanvasPosition(element);
        const fontSize = this.getDrawFontSize(element);
        this.ctx.font = `${fontSize}px "${element.font || 'Arial'}"`;
        const metrics = this.ctx.measureText(element.label);
        
        let x = position.x;
        if (element.align === 'center') {
            x = position.x - metrics.width / 2;
        } else if (element.align === 'right') {
            x = position.x - metrics.width;
        }

        return {
            x: x,
            y: position.y - fontSize,
            width: metrics.width,
            height: fontSize * 1.2
        };
    }

    redraw() {
        this.ctx.fillStyle = '#f9fafb';
        this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

        if (this.backgroundImage) {
            this.ctx.drawImage(this.backgroundImage, 0, 0, this.canvas.width, this.canvas.height);
        }

        this.elements.forEach((element) => {
            this.drawElement(element);
        });

        const footerText = document.getElementById('diploma-footer-text').value;
        if (footerText) {
            this.ctx.font = 'italic 14px Arial';
            this.ctx.fillStyle = '#999999';
            this.ctx.textAlign = 'center';
            this.ctx.fillText(footerText, this.canvas.width / 2, this.canvas.height - 20);
        }
    }

    drawElement(element) {
        const isSelected = element === this.selectedElement;
        
        // ===== CORRECCIÓN: Usar la fuente del elemento =====
        const position = this.getElementCanvasPosition(element);
        const fontSize = this.getDrawFontSize(element);
        this.ctx.font = `${fontSize}px "${element.font || 'Arial'}"`;
        this.ctx.fillStyle = element.color;
        this.ctx.textAlign = element.align || 'center';

        this.ctx.fillText(element.label, position.x, position.y);

        if (isSelected) {
            const bounds = this.getElementBounds(element);
            this.ctx.strokeStyle = '#00CFFF';
            this.ctx.lineWidth = 2;
            this.ctx.strokeRect(bounds.x - 5, bounds.y - 5, bounds.width + 10, bounds.height + 10);
            this.ctx.fillStyle = '#00CFFF';
            this.ctx.fillRect(position.x - 4, position.y - 4, 8, 8);
        }
    }

    updateElementsList() {
        const list = document.getElementById('diploma-elements-list');
        if (!this.elements.length) {
            list.innerHTML = '<p class="text-gray-400 text-sm">Arrastra campos para agregar elementos</p>';
            return;
        }

        list.innerHTML = this.elements.map((el, idx) => `
            <button type="button" class="diploma-element-row text-left w-full bg-gray-50 dark:bg-dark p-3 rounded-lg border-2 ${el === this.selectedElement ? 'border-brand' : 'border-gray-300 dark:border-gray-700'} cursor-pointer hover:border-brand transition" data-index="${idx}">
                <p class="font-bold text-sm">${this.escapeHtml(el.label)}</p>
                <p class="text-xs text-gray-500">X: ${Math.round(Number(el.x) || 0)}% Y: ${Math.round(Number(el.y) || 0)}%</p>
                <p class="text-xs ${el.csvColumn ? 'text-green-600 dark:text-green-400' : 'text-red-500'}">${el.csvColumn ? `CSV: ${this.escapeHtml(el.csvColumn)}` : 'CSV sin mapear'}</p>
            </button>
        `).join('');

        list.querySelectorAll('.diploma-element-row').forEach(row => {
            row.addEventListener('click', () => {
                this.selectElement(Number(row.dataset.index));
            });
        });
    }

    selectElement(index) {
        this.selectedElement = this.elements[index];
        this.showElementConfig(this.selectedElement);
        this.updateElementsList();
        this.redraw();
    }

    showElementConfig(element) {
        const config = document.getElementById('diploma-element-config');
        config.classList.remove('hidden');
        
        // MVP: Mostrar columna CSV actual
        const csvColumnSelect = document.getElementById('diploma-elem-csv-column');
        if (csvColumnSelect) {
            csvColumnSelect.value = element.csvColumn || '';
        }
        
        // ===== CORRECCIÓN: Mostrar fuente actual =====
        document.getElementById('diploma-elem-font').value = element.font || 'Arial';
        document.getElementById('diploma-elem-size').value = element.size;
        document.getElementById('diploma-elem-color').value = element.color;
        
        document.querySelectorAll('.diploma-align-btn').forEach(btn => {
            btn.classList.remove('bg-brand', 'text-dark');
            btn.classList.add('bg-gray-100', 'dark:bg-dark');
            
            if (btn.dataset.align === element.align) {
                btn.classList.remove('bg-gray-100', 'dark:bg-dark');
                btn.classList.add('bg-brand', 'text-dark');
            }
        });
    }

    hideElementConfig() {
        document.getElementById('diploma-element-config').classList.add('hidden');
    }

    // MVP: Generar columnMap a partir de elementos
    buildColumnMap() {
        const map = {};
        this.elements.forEach(el => {
            if (el.csvColumn) {
                map[el.id] = el.csvColumn;
            }
        });
        return map;
    }

    getConfiguration() {
        return {
            backgroundUrl: document.getElementById('diploma-bg-url').value,
            footerText: document.getElementById('diploma-footer-text').value,
            elements: this.elements.map(el => ({
                id: el.id,
                fieldId: el.fieldId || el.id,
                label: el.label,
                csvColumn: el.csvColumn,  // MVP: NUEVO
                font: el.font,
                x: el.x,
                y: el.y,
                size: el.size,
                color: el.color,
                align: el.align
            })),
            columnMap: this.buildColumnMap()  // MVP: NUEVO
        };
    }

    // MVP: Validar que todos los elementos tengan csvColumn mapeado
    validateDiplomaMapping() {
        const errors = [];
        
        if (!this.elements.length) {
            errors.push('Agrega al menos un elemento al diploma');
        }
        
        this.elements.forEach((element, idx) => {
            if (!element.csvColumn) {
                errors.push(`Elemento "${element.label}" (${idx + 1}): Debe mapear a una columna CSV`);
            } else if (!this.availableColumnsMap[element.csvColumn]) {
                errors.push(`Elemento "${element.label}": Columna "${element.csvColumn}" no existe en los resultados`);
            }
        });
        
        return {
            valid: errors.length === 0,
            errors: errors
        };
    }

    saveConfiguration() {
        // MVP: Validar mapeo obligatorio
        const validation = this.validateDiplomaMapping();
        
        if (!validation.valid) {
            const errorMsg = validation.errors.join('\n');
            if (window.showAlert) {
                window.showAlert({
                    type: 'error',
                    title: 'Validación fallida',
                    message: `No se puede guardar el diploma:\n\n${errorMsg}`
                });
            } else {
                console.error('Errores de validacion de diploma:\n\n' + errorMsg);
            }
            console.error('Validación de diploma fallida:', validation.errors);
            return;
        }
        
        const config = this.getConfiguration();
        if (window.onDiplomaSave) {
            window.onDiplomaSave(config);
        }
    }

    exportConfiguration() {
        const config = this.getConfiguration();
        const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'diploma-config.json';
        a.click();
        URL.revokeObjectURL(url);
    }
}

// Instancia global
let diplomasEditorInstance = null;
