// script.js - extracted from index.html

// Initialize mermaid (moved from inline <script>)
mermaid.initialize({
    startOnLoad: true,
    securityLevel: 'loose' // Allows click callbacks
});

// --- Global Data Stores ---
let ontologyClasses = [];     // TBox: { label, iri }
let ontologyProperties = [];  // TBox: { label, iri }
let elementsOnCanvas = [];    // ABox: Instance data
let elementCounter = 0;

let scale = 1;
let translateX = 0;
let translateY = 0;
let isPanning = false;

// --- NEW: Prefix Management ---
// Map<BaseIRI, Prefix> e.g. <"http://example.com/onto/", "ex">
let prefixMap = new Map(); 
// Map<Prefix, BaseIRI> e.g. <"owl", "http://www.w3.org/2002/07/owl#">
const defaultPrefixes = new Map([
    ['owl', 'http://www.w3.org/2002/07/owl#'],
    ['rdf', 'http://www.w3.org/1999/02/22-rdf-syntax-ns#'],
    ['rdfs', 'http://www.w3.org/2000/01/rdf-schema#'],
    ['xsd', 'http://www.w3.org/2001/XMLSchema#'],
    ['foaf', 'http://xmlns.com/foaf/0.1/'],
    ['skos', 'http://www.w3.org/2004/02/skos/core#']
]);

// --- State Variables ---
let selectedElement = null;
let currentConnection = null;
let currentTboxType = 'class'; // 'class' or 'property'
// Track if an element is being dragged (global) so we don't mistakenly
// interpret mouseup/clicks as modal backdrop clicks.
let isElementDragging = false;
// Track if the last mousedown started inside a modal content area. If so,
// don't close the modal on the following click even if the click ends on the backdrop.
let mouseDownInsideModalContent = false;

// --- RDF/N3 Constants ---
const { DataFactory, Parser } = N3;
const { namedNode, literal, blankNode, quad } = DataFactory;
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const RDFS_LABEL = 'http://www.w3.org/2000/01/rdf-schema#label';
const RDFS_CLASS = 'http://www.w3.org/2000/01/rdf-schema#Class';
const OWL_CLASS = 'http://www.w3.org/2002/07/owl#Class';
const OWL_OBJECT_PROPERTY = 'http://www.w3.org/2002/07/owl#ObjectProperty';

// --- DOM Element References ---
const paletteItems = document.querySelectorAll('.draggable-item');
const canvas = document.getElementById('canvas-container');
const canvasWindow = document.getElementById('canvasWindow'); // NEW
const canvasViewport = document.getElementById('canvasViewport'); // NEW
const svgCanvas = document.getElementById('svgCanvas');

const mermaidCodeOutput = document.getElementById('mermaidCode');
//delete const renderMermaidButton = document.getElementById('renderMermaid');
const mermaidRenderArea = document.getElementById('mermaidRenderArea');
const clearCanvasButton = document.getElementById('clearCanvas');
let placeholderText = document.getElementById('placeholder'); // NEW

// Sidebar
const classList = document.getElementById('classList');
const propertyList = document.getElementById('propertyList');
const addClassBtn = document.getElementById('addClassBtn');
const addPropertyBtn = document.getElementById('addPropertyBtn');
const fileUploader = document.getElementById('fileUploader');

// Instance Modal
const elementModal = document.getElementById('elementModal');
const elementModalClose = elementModal.querySelector('.close-button');
const elementIRIInput = document.getElementById('elementIRI');
const elementLabelInput = document.getElementById('elementLabel');
const elementClassSelect = document.getElementById('elementClassType');
const savePropertiesButton = document.getElementById('saveProperties');

// Connection Modal
const connectionModal = document.getElementById('connectionModal');
const connectionModalClose = connectionModal.querySelector('.close-button');
const connectionPropertySelect = document.getElementById('connectionPropertyType');
const saveConnectionButton = document.getElementById('saveConnection');
const reverseConnectionButton = document.getElementById('reverseConnection');
const deleteConnectionButton = document.getElementById('deleteConnection');

// NEW: TBox Modal
const tboxModal = document.getElementById('tboxModal');
const tboxModalClose = tboxModal.querySelector('.close-button');
const tboxModalTitle = document.getElementById('tboxModalTitle');
const tboxLabel = document.getElementById('tboxLabel');
const tboxBaseIRI = document.getElementById('tboxBaseIRI');
const tboxPrefix = document.getElementById('tboxPrefix');
const tboxSuffix = document.getElementById('tboxSuffix');
const tboxFullIRI = document.getElementById('tboxFullIRI');
const saveTboxItem = document.getElementById('saveTboxItem');

// NEW: Turtle Output
const generateTurtleBtn = document.getElementById('generateTurtleBtn');
const downloadTurtleBtn = document.getElementById('downloadTurtleBtn');
const turtleOutput = document.getElementById('turtleOutput');

// =================================================================
// --- SIDEBAR & TBOX LOGIC (REWRITTEN) ---
// =================================================================

function openTboxModal(type) {
    currentTboxType = type;
    // Reset form
    tboxLabel.value = '';
    tboxBaseIRI.value = '';
    tboxPrefix.value = '';
    tboxSuffix.value = '';
    tboxFullIRI.value = '';

    if (type === 'class') {
        tboxModalTitle.textContent = 'Create New Class';
        tboxLabel.placeholder = 'Person';
        tboxSuffix.placeholder = 'Person';
    } else {
        tboxModalTitle.textContent = 'Create New Object Property';
        tboxLabel.placeholder = 'knows';
        tboxSuffix.placeholder = 'knows';
    }
    tboxModal.style.display = 'block';
}

function updateFullIRI() {
    const base = tboxBaseIRI.value.endsWith('/') || tboxBaseIRI.value.endsWith('#') ? tboxBaseIRI.value : tboxBaseIRI.value + '/';
    tboxFullIRI.value = base + tboxSuffix.value;
}

function checkPrefix() {
    const base = tboxBaseIRI.value;
    if (prefixMap.has(base)) {
        tboxPrefix.value = prefixMap.get(base);
    }
}

function updatePrefixMap() {
    const base = tboxBaseIRI.value;
    const prefix = tboxPrefix.value;
    if (base && prefix) {
        // This handles the propagation rule:
        // Set this base to this prefix, overwriting any old one
        prefixMap.set(base, prefix);
    }
}

function saveTboxItemLogic() {
    const label = tboxLabel.value;
    const iri = tboxFullIRI.value;
    const base = tboxBaseIRI.value;
    const prefix = tboxPrefix.value;

    if (!label || !iri || !base || !prefix) {
        alert("Please fill in all fields: Label, Base IRI, Prefix, and Suffix.");
        return;
    }

    // Save/update the prefix mapping
    prefixMap.set(base, prefix);

    // Add to the correct ontology list
    if (currentTboxType === 'class') {
        if (ontologyClasses.find(c => c.iri === iri)) {
            alert("A Class with this IRI already exists."); return;
        }
        ontologyClasses.push({ label, iri });
    } else {
        if (ontologyProperties.find(p => p.iri === iri)) {
            alert("A Property with this IRI already exists."); return;
        }
        ontologyProperties.push({ label, iri });
    }
    
    updateSidebar();
    closeTboxModal();
}

function closeTboxModal() {
    tboxModal.style.display = 'none';
}

function updateSidebar() {
    // Clear lists
    classList.innerHTML = '';
    propertyList.innerHTML = '';

    // Populate Classes
    ontologyClasses.sort((a, b) => a.label.localeCompare(b.label));
    ontologyClasses.forEach(c => {
        const li = document.createElement('li');
        li.innerHTML = `${c.label} <span class="iri">${c.iri}</span>`;
        classList.appendChild(li);
    });

    // Populate Properties
    ontologyProperties.sort((a, b) => a.label.localeCompare(b.label));
    ontologyProperties.forEach(p => {
        const li = document.createElement('li');
        li.innerHTML = `${p.label} <span class="iri">${p.iri}</span>`;
        propertyList.appendChild(li);
    });
}



// =================================================================
// --- CANVAS & INSTANCE (ABOX) LOGIC ---
// =================================================================
// (This section is unchanged: drag/drop, createElementOnCanvas, 
//  renderElement, makeCanvasElementDraggable, selectElement, deleteElement)

let draggedItem = null;
paletteItems.forEach(item => {
    item.addEventListener('dragstart', (e) => {
        if (e.target.dataset.type === 'instance') {
            draggedItem = e.target;
        } else {
            e.preventDefault();
        }
    });
});

function createElementOnCanvas(x, y) { // x, y are now WORLD coords
    elementCounter++;
    const id = `rdfInstance${elementCounter}`;
    const initialLabel = `instance${elementCounter}`;
    const initialIRI = `http://example.com/data/${initialLabel}`;

    if (placeholderText) {
        placeholderText.style.display = 'none';
    }

    const newElementData = {
        id: id,
        type: 'instance', 
        label: initialLabel,
        iri: initialIRI,
        classLabel: null, 
        classIri: null,  
        x: x, // Use world x directly
        y: y, // Use world y directly
        connections: []
    };
    elementsOnCanvas.push(newElementData);
    renderElement(newElementData);
    
    selectedElement = newElementData;
    openModal(newElementData);
}

function renderElement(elementData) {
    let el = document.querySelector(`.canvas-element[data-id="${elementData.id}"]`);
    if (!el) {
        el = document.createElement('div');
        el.classList.add('canvas-element');
        el.dataset.id = elementData.id;
        el.dataset.type = elementData.type;
        canvasViewport.appendChild(el); // <-- CRITICAL: Append to viewport
    }
        el.style.left = `${elementData.x}px`;
    el.style.top = `${elementData.y}px`;
    const typeLabel = elementData.classLabel || '(No Type)';
    el.innerHTML = `
        <span class="label">${elementData.label}</span>
        <div class="info">
            <span class="key">Type:</span> ${typeLabel}
        </div>
        <span class="iri">${elementData.iri}</span>
        <div class="element-actions">
            <button class="edit-btn">Edit</button>
            <button class="delete-btn">Delete</button>
        </div>
        <div class="connector"></div>
    `;
    makeCanvasElementDraggable(el, elementData);
    el.querySelector('.edit-btn').addEventListener('click', (e) => {
        e.stopPropagation(); selectedElement = elementData; openModal(elementData);
    });
    el.querySelector('.delete-btn').addEventListener('click', (e) => {
        e.stopPropagation(); deleteElement(elementData.id);
    });
    el.querySelector('.connector').addEventListener('mousedown', (e) => {
        e.stopPropagation(); startDrawingConnection(elementData, el, e);
    });
el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!connectionSourceEl) { // <-- This is the fix
            selectElement(elementData);
        }
    });
}
function makeCanvasElementDraggable(el, elementData) {
    // We'll track drag using initial screen/world coordinates for consistent
    // behavior across zoom levels.
    let isDragging = false;
    let dragStartScreen = { x: 0, y: 0 };
    let dragStartWorld = { x: 0, y: 0 };

    el.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return; // only left button
        if (e.target.classList.contains('connector')) return;
        if (isDrawingConnection) return; // Don't drag if connecting

        isDragging = true;
        isElementDragging = true;
        selectElement(elementData);
        el.style.cursor = 'grabbing';
        el.style.zIndex = 20;

        // Record starting positions
        dragStartScreen = { x: e.clientX, y: e.clientY };
        dragStartWorld = { x: elementData.x, y: elementData.y };

        // Prevent text selection while dragging
        e.preventDefault();
    });

    // Listen on the WINDOW now for smooth dragging even when leaving the element
    canvasWindow.addEventListener('mousemove', (e) => {
        if (!isDragging) return;

        // Compute world delta from screen movement (accounts for zoom)
        const dxScreen = e.clientX - dragStartScreen.x;
        const dyScreen = e.clientY - dragStartScreen.y;
        const dxWorld = dxScreen / scale;
        const dyWorld = dyScreen / scale;

        elementData.x = dragStartWorld.x + dxWorld;
        elementData.y = dragStartWorld.y + dyWorld;

        el.style.left = `${elementData.x}px`;
        el.style.top = `${elementData.y}px`;
        updateConnectionsForElement(elementData.id);
    });

    // Listen on the WINDOW now
    canvasWindow.addEventListener('mouseup', () => {
        if (isDragging) {
            isDragging = false;
            isElementDragging = false;
            el.style.cursor = 'move';
            el.style.zIndex = 10;
            updateMermaidCode();
        }
        // ensure global flag is cleared even if mouseup comes after some other event
        isElementDragging = false;
    });
}
function selectElement(elementData) {
    document.querySelectorAll('.canvas-element.selected').forEach(el => el.classList.remove('selected'));
    const el = document.querySelector(`.canvas-element[data-id="${elementData.id}"]`);
    if (el) el.classList.add('selected');
    selectedElement = elementData;
}
function deleteElement(idToDelete) {
    elementsOnCanvas = elementsOnCanvas.filter(e => e.id !== idToDelete);
    elementsOnCanvas.forEach(el => {
        el.connections = el.connections.filter(conn => conn.targetId !== idToDelete);
    });
    const elInDOM = document.querySelector(`.canvas-element[data-id="${idToDelete}"]`);
    if (elInDOM) elInDOM.remove();
    if (elementsOnCanvas.length === 0) placeholderText.style.display = 'block';
    renderConnections();
    updateMermaidCode();
}

// =================================================================
// --- CANVAS CONNECTION LOGIC (SVG) ---
// =================================================================
// (This section is unchanged: start/draw/stop/cancel connection, 
//  addConnection, renderConnections, updateConnectionsForElement,
//  getElementCenter, getOptimalSide, getPortPosition, 
//  openConnModal, saveConnectionProperties, reverseConnection, deleteConnection)

let isDrawingConnection = false, connectionSourceEl = null, tempConnectionLine = null;
function startDrawingConnection(elementData, elementDom, e) {
    e.stopPropagation(); // Prevent canvas pan
    isDrawingConnection = true;
    connectionSourceEl = elementData;

    const startPos = getPortPosition(elementData, getOptimalSide(0, 0), 0); // Approx
    const { x, y } = getScreenToWorldCoords(e.clientX, e.clientY); // World coords

    tempConnectionLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    // Convert world coords to SVG-local coords (svg may be offset)
    const svgLeft = parseFloat(svgCanvas.style.left) || 0;
    const svgTop = parseFloat(svgCanvas.style.top) || 0;
    tempConnectionLine.setAttribute('x1', startPos.x - svgLeft);
    tempConnectionLine.setAttribute('y1', startPos.y - svgTop);
    tempConnectionLine.setAttribute('x2', x - svgLeft);
    tempConnectionLine.setAttribute('y2', y - svgTop);
    tempConnectionLine.setAttribute('class', 'temp-connection-line');
    
    // IMPORTANT: Append to svgCanvas, not viewport
    svgCanvas.appendChild(tempConnectionLine); 

    canvasWindow.addEventListener('mousemove', drawConnectionLine);
    canvasWindow.addEventListener('mouseup', stopDrawingConnection);
    canvasWindow.addEventListener('mouseleave', cancelDrawingConnection);
}

function drawConnectionLine(e) {
    if (!isDrawingConnection || !tempConnectionLine) return;
    const { x, y } = getScreenToWorldCoords(e.clientX, e.clientY); // World coords
    const svgLeft = parseFloat(svgCanvas.style.left) || 0;
    const svgTop = parseFloat(svgCanvas.style.top) || 0;
    tempConnectionLine.setAttribute('x2', x - svgLeft);
    tempConnectionLine.setAttribute('y2', y - svgTop);
}

function stopDrawingConnection(e) {
    if (!isDrawingConnection) return;
    
    if (tempConnectionLine) {
        tempConnectionLine.remove();
        tempConnectionLine = null;
    }
    
    // Check if mouse is over a valid target element
    const targetDom = e.target.closest('.canvas-element');
    if (targetDom && targetDom.dataset.id !== connectionSourceEl.id) {
        const targetData = elementsOnCanvas.find(el => el.id === targetDom.dataset.id);
        if (targetData) {
            addConnection(connectionSourceEl.id, targetData.id);
        }
    }
    
    cancelDrawingConnection();
}

function cancelDrawingConnection() {
    isDrawingConnection = false; 
    connectionSourceEl = null;
    if (tempConnectionLine) {
        tempConnectionLine.remove();
        tempConnectionLine = null;
    }
    canvasWindow.removeEventListener('mousemove', drawConnectionLine);
    canvasWindow.removeEventListener('mouseup', stopDrawingConnection);
    canvasWindow.removeEventListener('mouseleave', cancelDrawingConnection);
}
function addConnection(sourceId, targetId) {
    const sourceElement = elementsOnCanvas.find(e => e.id === sourceId);
    if (!sourceElement) return;
    const existing = sourceElement.connections.find(c => c.targetId === targetId);
    if (existing) { alert("A connection to this element already exists."); return; }
    sourceElement.connections.push({ targetId: targetId, propertyLabel: "Click to Edit", propertyIri: null });
    renderConnections(); updateMermaidCode();
}
function renderConnections() {
    // Prepare SVG drawing surface and ensure it covers the full world bounds
    svgCanvas.innerHTML = '';
    const portCounts = new Map();

    // Compute bounding box of all elements (including their DOM sizes)
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    elementsOnCanvas.forEach(el => {
        const dom = document.querySelector(`.canvas-element[data-id="${el.id}"]`);
        if (!dom) return;
        const left = el.x;
        const top = el.y;
        const right = left + dom.offsetWidth;
        const bottom = top + dom.offsetHeight;
        if (left < minX) minX = left;
        if (top < minY) minY = top;
        if (right > maxX) maxX = right;
        if (bottom > maxY) maxY = bottom;
    });

    // If there are no elements, size SVG to the viewport to avoid visual glitches
    if (minX === Infinity) {
        svgCanvas.style.left = '0px';
        svgCanvas.style.top = '0px';
        svgCanvas.style.width = canvasViewport.offsetWidth + 'px';
        svgCanvas.style.height = canvasViewport.offsetHeight + 'px';
        svgCanvas.setAttribute('viewBox', `0 0 ${canvasViewport.offsetWidth} ${canvasViewport.offsetHeight}`);
        svgCanvas.setAttribute('preserveAspectRatio', 'none');
    } else {
        const margin = 80; // extra space to ensure lines/arrowheads aren't clipped
        const svgLeft = Math.floor(minX - margin);
        const svgTop = Math.floor(minY - margin);
        const svgWidth = Math.ceil((maxX - minX) + margin * 2);
        const svgHeight = Math.ceil((maxY - minY) + margin * 2);

    // Position and size the SVG so it covers the world-area occupied by elements
    svgCanvas.style.left = svgLeft + 'px';
    svgCanvas.style.top = svgTop + 'px';
    svgCanvas.style.width = svgWidth + 'px';
    svgCanvas.style.height = svgHeight + 'px';
    svgCanvas.setAttribute('viewBox', `0 0 ${svgWidth} ${svgHeight}`);
    svgCanvas.setAttribute('preserveAspectRatio', 'none');

        // Helper to convert world coords to SVG-local coords
        const toSvgX = (x) => x - svgLeft;
        const toSvgY = (y) => y - svgTop;

        // Draw connections using SVG-local coordinates
        elementsOnCanvas.forEach(sourceEl => {
            sourceEl.connections.forEach(conn => {
                const targetEl = elementsOnCanvas.find(e => e.id === conn.targetId);
                if (targetEl) {
                    const sourceCenter = getElementCenter(sourceEl), targetCenter = getElementCenter(targetEl);
                    const dx = targetCenter.x - sourceCenter.x, dy = targetCenter.y - sourceCenter.y;
                    const sourceSide = getOptimalSide(dx, dy), targetSide = getOptimalSide(-dx, -dy);
                    const sourceKey = `${sourceEl.id}-${sourceSide}`, sourceIndex = portCounts.get(sourceKey) || 0;
                    portCounts.set(sourceKey, sourceIndex + 1);
                    const sourcePos = getPortPosition(sourceEl, sourceSide, sourceIndex);
                    const targetKey = `${targetEl.id}-${targetSide}`, targetIndex = portCounts.get(targetKey) || 0;
                    portCounts.set(targetKey, targetIndex + 1);
                    const targetPos = getPortPosition(targetEl, targetSide, targetIndex);

                    const sx = toSvgX(sourcePos.x);
                    const sy = toSvgY(sourcePos.y);
                    const tx = toSvgX(targetPos.x);
                    const ty = toSvgY(targetPos.y);

                    const pathData = `M ${sx} ${sy} L ${tx} ${ty}`;
                    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                    line.setAttribute('d', pathData);
                    line.setAttribute('class', 'connection-line');
                    svgCanvas.appendChild(line);
                    const hitbox = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                    hitbox.setAttribute('d', pathData);
                    hitbox.setAttribute('class', 'connection-hitbox');
                    hitbox.addEventListener('click', () => openConnModal(sourceEl.id, targetEl.id));
                    hitbox.addEventListener('mouseover', () => line.classList.add('hovered'));
                    hitbox.addEventListener('mouseout', () => line.classList.remove('hovered'));
                    svgCanvas.appendChild(hitbox);
                }
            });
        });
        return;
    }

    // If we reached here, there were no elements; nothing more to draw.
}
function updateConnectionsForElement(elementId) { renderConnections(); }
function getElementCenter(elementData) {
    const el = document.querySelector(`.canvas-element[data-id="${elementData.id}"]`);
    if (!el) return { x: 0, y: 0 };
    return { x: elementData.x + (el.offsetWidth / 2), y: elementData.y + (el.offsetHeight / 2) };
}
function getOptimalSide(dx, dy) {
    if (Math.abs(dx) > Math.abs(dy)) { return (dx > 0) ? 'right' : 'left'; }
    else { return (dy > 0) ? 'bottom' : 'top'; }
}
function getPortPosition(elementData, side, index) {
    const el = document.querySelector(`.canvas-element[data-id="${elementData.id}"]`);
    if (!el) return { x: 0, y: 0 };
    const baseX = elementData.x, baseY = elementData.y, width = el.offsetWidth, height = el.offsetHeight;
    const portSpacing = 15, edgeMargin = 20;
    let maxDimension = (side === 'top' || side === 'bottom') ? width - (edgeMargin * 2) : height - (edgeMargin * 2);
    const maxPorts = Math.max(1, Math.floor(maxDimension / portSpacing));
    const offset = edgeMargin + ((index * portSpacing) % (portSpacing * maxPorts));
    switch (side) {
        case 'top': return { x: baseX + offset, y: baseY };
        case 'bottom': return { x: baseX + offset, y: baseY + height };
        case 'left': return { x: baseX, y: baseY + offset };
        case 'right': default: return { x: baseX + width, y: baseY + offset };
    }
}
function openConnModal(sourceId, targetId) {
    const sourceElement = elementsOnCanvas.find(e => e.id === sourceId);
    if (!sourceElement) return;
    const connection = sourceElement.connections.find(c => c.targetId === targetId);
    if (!connection) return;
    currentConnection = { sourceId, targetId, connection };
    connectionPropertySelect.innerHTML = '<option value="">-- Select an Object Property --</option>';
    ontologyProperties.forEach(p => {
        const option = document.createElement('option');
        option.value = p.iri; option.textContent = p.label;
        if (p.iri === connection.propertyIri) { option.selected = true; }
        connectionPropertySelect.appendChild(option);
    });
    connectionModal.style.display = 'block';
}
function closeConnectionModal() {
    connectionModal.style.display = 'none';
    currentConnection = null;
}

function saveConnectionProperties() {
    if (!currentConnection) return;
    const { connection } = currentConnection;
    const selectedIri = connectionPropertySelect.value;
    const selectedOption = connectionPropertySelect.querySelector(`option[value="${selectedIri}"]`);
    connection.propertyIri = selectedIri;
    connection.propertyLabel = selectedOption ? selectedOption.textContent : "Click to Edit";
    closeConnectionModal(); renderConnections(); updateMermaidCode();
}
function reverseConnection() {
    if (!currentConnection) return;
    const { sourceId, targetId, connection } = currentConnection;
    const sourceElement = elementsOnCanvas.find(e => e.id === sourceId);
    const targetElement = elementsOnCanvas.find(e => e.id === targetId);
    if (!sourceElement || !targetElement) return;
    const reverseExists = targetElement.connections.find(c => c.targetId === sourceId);
    if (reverseExists) { alert(`A connection from "${targetElement.label}" to "${sourceElement.label}" already exists.`); return; }
    sourceElement.connections = sourceElement.connections.filter(c => c.targetId !== targetId);
    targetElement.connections.push({ targetId: sourceId, propertyLabel: connection.propertyLabel, propertyIri: connection.propertyIri });
    closeConnectionModal(); renderConnections(); updateMermaidCode();
}
function deleteConnection() {
    if (!currentConnection) return;
    const { sourceId, targetId } = currentConnection;
    const sourceElement = elementsOnCanvas.find(e => e.id === sourceId);
    if (!sourceElement) return;
    sourceElement.connections = sourceElement.connections.filter(c => c.targetId !== targetId);
    closeConnectionModal(); renderConnections(); updateMermaidCode();
}

/**
 * Applies the current pan/zoom transform to the viewport.
 */
function updateTransform() {
    canvasViewport.style.transform = `translate(${translateX}px, ${translateY}px) scale(${scale})`;
}

/**
 * Converts mouse screen coordinates to "world" coordinates inside the viewport.
 */
function getScreenToWorldCoords(screenX, screenY) {
    const rect = canvasWindow.getBoundingClientRect();
    const worldX = (screenX - rect.left - translateX) / scale;
    const worldY = (screenY - rect.top - translateY) / scale;
    return { x: worldX, y: worldY };
}

// =================================================================
// --- INSTANCE MODAL LOGIC ---
// =================================================================
// (This section is unchanged: openModal, closeModal, saveProperties)

function openModal(elementData) {
    elementIRIInput.value = elementData.iri;
    elementLabelInput.value = elementData.label;
    elementClassSelect.innerHTML = '<option value="">-- Select a Class --</option>';
    ontologyClasses.forEach(c => {
        const option = document.createElement('option');
        option.value = c.iri; option.textContent = c.label;
        if (c.iri === elementData.classIri) { option.selected = true; }
        elementClassSelect.appendChild(option);
    });
    elementModal.style.display = 'block';
}
function closeModal() {
    elementModal.style.display = 'none';
    selectedElement = null; 
}
function saveProperties() {
    if (!selectedElement) return;
    selectedElement.iri = elementIRIInput.value;
    selectedElement.label = elementLabelInput.value;
    const selectedIri = elementClassSelect.value;
    const selectedOption = elementClassSelect.querySelector(`option[value="${selectedIri}"]`);
    selectedElement.classIri = selectedIri;
    selectedElement.classLabel = selectedOption ? selectedOption.textContent : null;
    renderElement(selectedElement);
    updateMermaidCode();
    closeModal();
}



// =================================================================
// --- MERMAID, FILE, & TURTLE LOGIC (HEAVILY UPDATED) ---
// =================================================================

function updateMermaidCode() {
    if (elementsOnCanvas.length === 0) {
          mermaidCodeOutput.textContent = 'graph TD;';
//delete        renderMermaidButton.click();
        renderMermaidDiagram();
        return;
    }
    let mermaidGraph = 'graph TD\n', definitions = '', links = '';
    elementsOnCanvas.forEach(el => {
        const label = `Label: ${el.label}`;
        const type = `Type: ${el.classLabel || 'N/A'}`;
        const iri = `IRI: ${el.iri}`;
        const nodeLabel = `"${label}<br>${type}<br>${iri}"`.replace(/"/g, '&quot;');
       definitions += `    ${el.id}[${nodeLabel}]\n`;
    });
    elementsOnCanvas.forEach(el => {
       el.connections.forEach(conn => {
            const targetElement = elementsOnCanvas.find(e => e.id === conn.targetId);
            if (targetElement) {
                const connLabel = conn.propertyLabel.replace(/"/g, '&quot;');
                links += `    ${el.id} -- "${connLabel}" --> ${targetElement.id}\n`;
            }
        });
    });
mermaidCodeOutput.textContent = (mermaidGraph + definitions + '\n' + links).trim();
renderMermaidDiagram();
//delete    renderMermaidButton.click();
}

async function renderMermaidDiagram() {
    mermaidRenderArea.textContent = mermaidCodeOutput.textContent;
    try {
        const { svg, bindFunctions } = await mermaid.render('mermaidSvgId', mermaidCodeOutput.textContent);
        mermaidRenderArea.innerHTML = svg;
        if (bindFunctions) { bindFunctions(mermaidRenderArea); }
    } catch (error) {
        mermaidRenderArea.innerHTML = `<p style="color: red;">Error rendering Mermaid diagram: ${error.message}</p>`;
        console.error("Mermaid render error:", error);
    }
}

// --- File Loading ---
function handleFileLoad(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
        const fileContent = e.target.result;
        if (confirm('This will clear the current canvas and ontology. Are you sure?')) {
            parseTurtle(fileContent);
        }
        event.target.value = null; 
    };
    reader.onerror = (e) => alert("Error reading file.");
    reader.readAsText(file);
}

function getLocalName(iri) {
    if (!iri) return 'blank_node';
    try {
        const url = new URL(iri);
        if (url.hash) { return url.hash.substring(1); }
        return url.pathname.split('/').pop();
    } catch (e) {
        return iri.split(/\/|#|:/).pop();
    }
}

function parseTurtle(turtleString) {
    clearAll();
    const parser = new Parser();
    const subjects = new Map();
    const tempClasses = new Map();
    const tempProperties = new Map();

    function getSubject(iri) {
        // Skip blank nodes
        if (iri.startsWith('_:')) {
            return null;
        }
        if (!subjects.has(iri)) {
            subjects.set(iri, { labels: [], types: [], connections: [] });
        }
        return subjects.get(iri);
    }

    try {
        parser.parse(turtleString, (error, quad, prefixes) => {
            if (error) {
                alert("Error parsing Turtle file. Check console for details.");
                console.error(error);
                return;
            }
            
            // NEW: Store imported prefixes
            if(prefixes) {
                for (const prefix in prefixes) {
                    prefixMap.set(prefixes[prefix].id, prefix);
                }
            }

            if (quad) {
                const subjIri = quad.subject.id;
                const predIri = quad.predicate.id;

                // Skip if subject is a blank node
                if (subjIri.startsWith('_:')) {
                    return;
                }

                const subject = getSubject(subjIri);
                if (!subject) return; // Skip if subject was filtered out

                if (quad.object.termType === 'Literal') {
                    if (predIri === RDFS_LABEL) {
                        subject.labels.push(quad.object.value);
                    }
                } else if (quad.object.termType === 'NamedNode') {
                    const objIri = quad.object.id;
                    if (predIri === RDF_TYPE) {
                        subject.types.push(objIri);
                        if (objIri === RDFS_CLASS || objIri === OWL_CLASS) {
                            if (!tempClasses.has(subjIri)) tempClasses.set(subjIri, { label: null });
                        } else if (objIri === OWL_OBJECT_PROPERTY) {
                            if (!tempProperties.has(subjIri)) tempProperties.set(subjIri, { label: null });
                        }
                    } else {
                        // Skip connections to blank nodes
                        if (!objIri.startsWith('_:')) {
                            subject.connections.push({ predIri: predIri, objIri: objIri });
                        }
                    }
                }
            } else {
                // --- Parsing is complete, only process classes and properties ---
                subjects.forEach((data, iri) => {
                    const label = data.labels.length > 0 ? data.labels[0] : getLocalName(iri);
                    if (tempClasses.has(iri)) tempClasses.set(iri, { label: label });
                    if (tempProperties.has(iri)) tempProperties.set(iri, { label: label });
                });
                
                // Only add classes and properties to the ontology
                tempClasses.forEach((data, iri) => {
                    ontologyClasses.push({ label: data.label || getLocalName(iri), iri });
                });
                tempProperties.forEach((data, iri) => {
                    ontologyProperties.push({ label: data.label || getLocalName(iri), iri });
                });

                // Update the sidebar with new classes and properties
                updateSidebar();

                // Keep canvas empty and maintain placeholder
                placeholderText.style.display = 'block';
                
                // Initialize empty mermaid diagram
                mermaidCodeOutput.textContent = 'graph TD;';
                renderMermaidDiagram();
            }
        });
    } catch (parseError) {
        alert("Error processing Turtle file. Check console for details.");
        console.error(parseError);
    }
}


// =================================================================
// --- NEW: TURTLE GENERATION LOGIC ---
// =================================================================

/**
 * Finds the best-matching prefix for a full IRI.
 * Returns a "prefixed" name (e.g., "ex:Person") or the full IRI in brackets.
 */
function getPrefixedName(iri, usedPrefixes) {
    // Check user-defined prefixes first (BaseIRI -> Prefix)
    let bestBase = null;
    for (const base of prefixMap.keys()) {
        if (iri.startsWith(base)) {
            if (bestBase === null || base.length > bestBase.length) {
                bestBase = base;
            }
        }
    }
    if (bestBase) {
        const prefix = prefixMap.get(bestBase);
        usedPrefixes.set(prefix, bestBase); // Mark this prefix as used
        return `${prefix}:${iri.substring(bestBase.length)}`;
    }

    // Check default prefixes (Prefix -> BaseIRI)
    for (const [prefix, base] of defaultPrefixes.entries()) {
        if (iri.startsWith(base)) {
            // No need to add to usedPrefixes, they are defaults
            return `${prefix}:${iri.substring(base.length)}`;
        }
    }
    
    // Fallback
    return `<${iri}>`;
}

function generateTurtle() {
    let turtleString = "";
    const usedPrefixes = new Map(); // Map<Prefix, BaseIRI>
    const usedClasses = new Map(); // Map<IRI, Label>
    const usedProperties = new Map(); // Map<IRI, Label>

    // 1. Collect all used TBox items and ABox data
    const instances = []; // Will store formatted instance data
    
    elementsOnCanvas.forEach(inst => {
        // Add instance class to TBox
        if (inst.classIri) {
            usedClasses.set(inst.classIri, inst.classLabel || getLocalName(inst.classIri));
        }
        
        // Add all connection properties to TBox
        inst.connections.forEach(conn => {
            if (conn.propertyIri) {
                usedProperties.set(conn.propertyIri, conn.propertyLabel || getLocalName(conn.propertyIri));
            }
        });
        
        // Store instance data for later
        instances.push(inst);
    });

    // 2. Build Prefix strings
    // We call getPrefixedName on all IRIs first to populate `usedPrefixes`
    const allTBoxIRIs = [...usedClasses.keys(), ...usedProperties.keys()];
    const allABoxIRIs = elementsOnCanvas.flatMap(inst => [inst.iri, inst.classIri, ...inst.connections.map(c => c.propertyIri)]);
    
    [...allTBoxIRIs, ...allABoxIRIs].forEach(iri => {
        if (iri) getPrefixedName(iri, usedPrefixes); // This populates usedPrefixes
    });

    // Add default prefixes
    defaultPrefixes.forEach((base, prefix) => {
        turtleString += `@prefix ${prefix}: <${base}> .\n`;
    });
    // Add used custom prefixes
    usedPrefixes.forEach((base, prefix) => {
        turtleString += `@prefix ${prefix}: <${base}> .\n`;
    });

    // 3. Add Object Properties
    turtleString += "\n#################################################################\n#     Object Properties\n#################################################################\n\n";
    if (usedProperties.size === 0) turtleString += "# (No object properties used in graph)\n";
    usedProperties.forEach((label, iri) => {
        const prefixedName = getPrefixedName(iri, usedPrefixes);
        turtleString += `${prefixedName}\n    rdf:type owl:ObjectProperty ;\n    rdfs:label "${label}"@en .\n\n`;
    });

    // 4. Add Classes
    turtleString += "#################################################################\n#     Classes\n#################################################################\n\n";
    if (usedClasses.size === 0) turtleString += "# (No classes used in graph)\n";
    usedClasses.forEach((label, iri) => {
        const prefixedName = getPrefixedName(iri, usedPrefixes);
        turtleString += `${prefixedName}\n    rdf:type owl:Class ;\n    rdfs:label "${label}"@en .\n\n`;
    });

    // 5. Add Instances
    turtleString += "#################################################################\n#     Instance Data\n#################################################################\n\n";
    if (instances.length === 0) turtleString += "# (No instances in graph)\n";
    
    // Group connections by predicate
    instances.forEach(inst => {
        const instName = getPrefixedName(inst.iri, usedPrefixes);
        const className = getPrefixedName(inst.classIri, usedPrefixes);
        
        turtleString += `${instName}\n    rdf:type ${className} ,\n             owl:NamedIndividual ;\n    rdfs:label "${inst.label}"@en`;

        const props = new Map(); // Map<PropertyIRI, TargetIRIs[]>
        inst.connections.forEach(conn => {
            if (conn.propertyIri) {
                if (!props.has(conn.propertyIri)) {
                    props.set(conn.propertyIri, []);
                }
                const targetInst = elementsOnCanvas.find(el => el.id === conn.targetId);
                if (targetInst) {
                    props.get(conn.propertyIri).push(getPrefixedName(targetInst.iri, usedPrefixes));
                }
            }
        });

        if (props.size > 0) {
            turtleString += " ;\n";
            let propCount = 0;
            props.forEach((targets, propIri) => {
                const propName = getPrefixedName(propIri, usedPrefixes);
                const targetList = targets.join(" ,\n                 ");
                turtleString += `    ${propName} ${targetList}`;
                
                propCount++;
                if (propCount < props.size) {
                    turtleString += " ;\n";
                }
            });
        }
        turtleString += " .\n\n";
    });

    turtleOutput.value = turtleString;
    downloadTurtleBtn.style.display = 'inline-block';
}

function downloadTurtle() {
    const text = turtleOutput.value;
    if (!text) {
        alert("Please generate the Turtle file first.");
        return;
    }
    const blob = new Blob([text], { type: 'text/turtle' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'graph.ttl';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
}


// =================================================================
// --- GLOBAL EVENT LISTENERS ---
// =================================================================

function clearAll() {
    // Clear data structures
    ontologyClasses = [];
    ontologyProperties = [];
    elementsOnCanvas = [];
    prefixMap.clear();

    // Clear any existing elements from viewport
    canvasViewport.querySelectorAll('.canvas-element').forEach(el => el.remove());
    
    // Clear SVG canvas
    svgCanvas.innerHTML = '';
    
    // Reset transform and scale
    scale = 1;
    translateX = 0;
    translateY = 0;
    updateTransform();

    // Show placeholder
    if (placeholderText) {
        placeholderText.style.display = 'block';
    }

    // Reset counters and references
    elementCounter = 0;
    selectedElement = null;
    connectionSource = null;
    currentConnection = null;

    // Clear outputs
    updateSidebar();
    mermaidCodeOutput.textContent = 'graph TD;';
    mermaidRenderArea.innerHTML = 'graph TD;';
    turtleOutput.value = '';
    downloadTurtleBtn.style.display = 'none';

}

// --- NEW: Pan and Zoom Listeners ---
canvasWindow.addEventListener('wheel', (e) => {
    e.preventDefault();
    const zoomSpeed = 0.1;
    const minScale = 0.2;
    const maxScale = 3.0;
    
    const rect = canvasWindow.getBoundingClientRect();
    // Mouse position relative to canvasWindow
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    
    // Mouse position *in the viewport* (world coords)
    const worldX = (mouseX - translateX) / scale;
    const worldY = (mouseY - translateY) / scale;
    
    // Calculate new scale
    const delta = -e.deltaY * (zoomSpeed / 100);
    let newScale = scale + delta;
    newScale = Math.max(minScale, Math.min(maxScale, newScale));
    
    // Calculate new translation to keep mouse position fixed ("zoom to cursor")
    translateX = mouseX - worldX * newScale;
    translateY = mouseY - worldY * newScale;

    scale = newScale;
    updateTransform();
});

canvasWindow.addEventListener('mousedown', (e) => {
    // Don't pan if clicking on a node, connector, or hitbox
    if (e.target.closest('.canvas-element, .connection-hitbox, .connector')) {
        return;
    }
    // Don't pan if right-clicking
    if (e.button !== 0) return; 

    isPanning = true;
    canvasViewport.classList.add('panning');
});

canvasWindow.addEventListener('mousemove', (e) => {
    if (!isPanning) return;
    
    // We must check if we are *not* dragging an element
    // The 'isDragging' check in makeCanvasElementDraggable handles this,
    // but this check is for panning the canvas itself.
    // The `isPanning` flag is sufficient.
    
    translateX += e.movementX;
    translateY += e.movementY;
    updateTransform();
});

canvasWindow.addEventListener('mouseup', () => {
    isPanning = false;
    canvasViewport.classList.remove('panning');
});

canvasWindow.addEventListener('mouseleave', () => {
    // Stop panning if mouse leaves window
    isPanning = false;
    canvasViewport.classList.remove('panning');
});

// --- Sidebar Buttons ---
addClassBtn.addEventListener('click', () => openTboxModal('class'));
addPropertyBtn.addEventListener('click', () => openTboxModal('property'));
fileUploader.addEventListener('change', handleFileLoad);
clearCanvasButton.addEventListener('click', () => {
    if (confirm('Are you sure you want to clear all instances and ontology definitions?')) {
        clearAll();
    }
});

// --- Instance Modal ---
savePropertiesButton.addEventListener('click', saveProperties);
elementModalClose.addEventListener('click', closeModal);

// --- Connection Modal ---
saveConnectionButton.addEventListener('click', saveConnectionProperties);
connectionModalClose.addEventListener('click', closeConnectionModal);
reverseConnectionButton.addEventListener('click', reverseConnection);
deleteConnectionButton.addEventListener('click', deleteConnection);

// --- TBox Modal ---
saveTboxItem.addEventListener('click', saveTboxItemLogic);
tboxModalClose.addEventListener('click', closeTboxModal);
tboxBaseIRI.addEventListener('blur', checkPrefix); // Check for prefix on blur
tboxPrefix.addEventListener('blur', updatePrefixMap); // Update map on blur
tboxBaseIRI.addEventListener('input', updateFullIRI);
tboxSuffix.addEventListener('input', updateFullIRI);
tboxLabel.addEventListener('input', () => { // Auto-fill suffix from label
    if (tboxSuffix.value === '' || tboxSuffix.value === tboxLabel.value.slice(0, -1)) {
        tboxSuffix.value = tboxLabel.value.replace(/\s+/g, ''); // Remove spaces
        updateFullIRI();
    }
});

// --- Output Buttons ---
//delete renderMermaidButton.addEventListener('click', renderMermaidDiagram);
generateTurtleBtn.addEventListener('click', generateTurtle);
downloadTurtleBtn.addEventListener('click', downloadTurtle);

// --- Global Clicks ---
window.addEventListener('click', (event) => {
    // If a drag is in progress, ignore backdrop clicks that originate from
    // that drag (this prevents accidental modal close when releasing mouse
    // outside the modal after dragging).
    if (isElementDragging || isDrawingConnection) return;

    // If the mousedown began inside modal content, treat this as an
    // intentional interaction with the modal and do not close it on click.
    if (mouseDownInsideModalContent) {
        mouseDownInsideModalContent = false;
        return;
    }

    if (event.target === elementModal) closeModal();
    if (event.target === connectionModal) closeConnectionModal();
    if (event.target === tboxModal) closeTboxModal();
});

// Track where mousedown started so we don't close modals when the user
// starts an interaction inside the modal content and finishes outside it.
window.addEventListener('mousedown', (e) => {
    mouseDownInsideModalContent = !!e.target.closest('.modal-content');
});
canvasWindow.addEventListener('click', (e) => {
    // Check for clicks on the window or viewport (background)
    if (e.target === canvasWindow || e.target === canvasViewport) {
        document.querySelectorAll('.canvas-element.selected').forEach(el => el.classList.remove('selected'));
        selectedElement = null;
    }
});

// --- DRAG/DROP LISTENERS (UPDATE) ---
canvasWindow.addEventListener('dragover', (e) => e.preventDefault());

canvasWindow.addEventListener('drop', (e) => {
    e.preventDefault();
    if (draggedItem && draggedItem.dataset.type === 'instance') {
        // Convert screen drop coords to world coords
        const { x, y } = getScreenToWorldCoords(e.clientX, e.clientY);
        createElementOnCanvas(x, y);
        draggedItem = null;
    }
});

// --- Initial Load ---
updateSidebar();
updateTransform(); // NEW: Apply initial transform
