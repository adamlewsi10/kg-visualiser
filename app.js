/* eslint-env browser */
/* global d3 */
(() => {
  const cfg = window.KG_CONFIG || {};
  const API_BASE = (cfg.API_BASE_URL || '').replace(/\/+$/, '');
  const API_PATH = cfg.API_PATH || '/api/graph';
  const PASSWORD_GATE = cfg.PASSWORD_GATE === true;
  let TOKEN = cfg.ACCESS_TOKEN || '';
  const PW_KEY = 'kg.site_password';

  if (PASSWORD_GATE) {
    try {
      const stored = sessionStorage.getItem(PW_KEY);
      if (stored) TOKEN = stored;
    } catch (_) { /* sessionStorage unavailable */ }
  }

  function promptForPassword(message) {
    const pw = window.prompt(message || 'Site password:');
    if (!pw) return null;
    TOKEN = pw;
    try { sessionStorage.setItem(PW_KEY, pw); } catch (_) {}
    return pw;
  }

  function clearPassword() {
    TOKEN = '';
    try { sessionStorage.removeItem(PW_KEY); } catch (_) {}
  }

  const TYPE_COLOURS = {
    person: getCss('--t-person'),
    company: getCss('--t-company'),
    project: getCss('--t-project'),
    concept: getCss('--t-concept'),
    tool: getCss('--t-tool'),
    framework: getCss('--t-framework'),
    document: getCss('--t-document'),
  };
  const UNKNOWN_COLOUR = getCss('--t-unknown');

  function getCss(v) {
    return getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  }

  function colourFor(type) {
    return TYPE_COLOURS[type] || UNKNOWN_COLOUR;
  }

  const els = {
    svg: d3.select('#graph'),
    search: document.getElementById('search'),
    typeFilter: document.getElementById('type-filter'),
    refresh: document.getElementById('refresh'),
    updated: document.getElementById('updated'),
    loading: document.getElementById('loading'),
    error: document.getElementById('error'),
    stats: {
      nodes: document.getElementById('stat-nodes'),
      edges: document.getElementById('stat-edges'),
      orphans: document.getElementById('stat-orphans'),
      cluster: document.getElementById('stat-cluster'),
    },
    legend: document.getElementById('legend'),
    panel: document.getElementById('panel'),
    panelClose: document.querySelector('#panel .close'),
    panelName: document.getElementById('panel-name'),
    panelType: document.getElementById('panel-type'),
    panelContext: document.getElementById('panel-context'),
    panelConnections: document.getElementById('panel-connections'),
    panelConnCount: document.getElementById('panel-conn-count'),
    panelSources: document.getElementById('panel-sources'),
    panelSourceCount: document.getElementById('panel-source-count'),
  };

  let graph = { nodes: [], edges: [], stats: null };
  let nodesById = new Map();
  let adjacency = new Map(); // name -> [{neighbour, type, source_note}]
  let sim = null;
  let svgGroups = null;
  let activeTypes = new Set(); // empty = all
  let selectedNode = null;

  async function fetchGraph(attempt = 0) {
    if (PASSWORD_GATE && !TOKEN) {
      if (!promptForPassword('Site password:')) {
        showError('Password required to view the graph.');
        return;
      }
    }
    showLoading(true);
    showError(null);
    try {
      const headers = TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {};
      const url = `${API_BASE}${API_PATH}`;
      const res = await fetch(url, { headers, cache: 'no-store' });
      if (res.status === 401 && PASSWORD_GATE && attempt < 2) {
        clearPassword();
        showLoading(false);
        if (!promptForPassword('Incorrect password — try again:')) {
          showError('Password required to view the graph.');
          return;
        }
        return fetchGraph(attempt + 1);
      }
      if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);
      graph = await res.json();
      indexGraph();
      populateTypeFilter();
      renderLegend();
      renderStats();
      renderUpdated();
      renderGraph();
    } catch (err) {
      console.error(err);
      showError(`Could not load graph: ${err.message}`);
    } finally {
      showLoading(false);
    }
  }

  function indexGraph() {
    nodesById = new Map(graph.nodes.map((n) => [n.name, n]));
    adjacency = new Map();
    for (const n of graph.nodes) adjacency.set(n.name, []);
    for (const e of graph.edges) {
      if (!adjacency.has(e.from)) adjacency.set(e.from, []);
      if (!adjacency.has(e.to)) adjacency.set(e.to, []);
      adjacency.get(e.from).push({ other: e.to, type: e.type, source_note: e.source_note, dir: 'out' });
      adjacency.get(e.to).push({ other: e.from, type: e.type, source_note: e.source_note, dir: 'in' });
    }
  }

  function populateTypeFilter() {
    const counts = graph.stats?.type_counts || {};
    const types = Object.keys(counts).sort();
    els.typeFilter.innerHTML = '<option value="">all types</option>' +
      types.map((t) => `<option value="${t}">${t} (${counts[t]})</option>`).join('');
  }

  function renderLegend() {
    const counts = graph.stats?.type_counts || {};
    const types = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
    els.legend.innerHTML = types.map((t) => `
      <div class="row" data-type="${t}">
        <span class="swatch" style="background:${colourFor(t)}"></span>
        <span>${t}</span><span class="count">${counts[t]}</span>
      </div>
    `).join('');
    els.legend.querySelectorAll('.row').forEach((row) => {
      row.addEventListener('click', () => toggleType(row.dataset.type, row));
    });
  }

  function toggleType(type, rowEl) {
    if (activeTypes.has(type)) {
      activeTypes.delete(type);
      rowEl.classList.remove('disabled');
    } else if (activeTypes.size === 0) {
      // first click: solo this type
      els.legend.querySelectorAll('.row').forEach((r) => {
        if (r.dataset.type !== type) {
          activeTypes.add(`__hide_${r.dataset.type}`);
          r.classList.add('disabled');
        }
      });
      activeTypes = new Set(graph.nodes.map(n => n.type).filter(t => t !== type));
      activeTypes.delete(type);
    } else {
      activeTypes.add(type);
      rowEl.classList.add('disabled');
    }
    applyFilters();
  }

  function renderStats() {
    const s = graph.stats || {};
    els.stats.nodes.textContent = s.total_nodes ?? graph.nodes.length;
    els.stats.edges.textContent = s.total_edges ?? graph.edges.length;
    els.stats.orphans.textContent = s.orphans ?? 0;
    els.stats.cluster.textContent = largestClusterSize();
  }

  function largestClusterSize() {
    const visited = new Set();
    let max = 0;
    for (const start of nodesById.keys()) {
      if (visited.has(start)) continue;
      let size = 0;
      const queue = [start];
      while (queue.length) {
        const n = queue.shift();
        if (visited.has(n)) continue;
        visited.add(n);
        size++;
        for (const a of (adjacency.get(n) || [])) {
          if (!visited.has(a.other)) queue.push(a.other);
        }
      }
      if (size > max) max = size;
    }
    return max;
  }

  function renderUpdated() {
    const ts = graph.stats?.kg_last_updated;
    if (!ts) { els.updated.textContent = ''; return; }
    const d = new Date(ts);
    const ago = humanAgo(d);
    els.updated.textContent = `kg updated ${ago}`;
    els.updated.title = d.toLocaleString();
  }

  function humanAgo(d) {
    const s = Math.floor((Date.now() - d.getTime()) / 1000);
    if (s < 60) return `${s}s ago`;
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    return `${Math.floor(s / 86400)}d ago`;
  }

  function renderGraph() {
    els.svg.selectAll('*').remove();

    const width = els.svg.node().clientWidth;
    const height = els.svg.node().clientHeight;

    const root = els.svg.append('g').attr('class', 'root');
    const linkGroup = root.append('g').attr('class', 'links');
    const labelGroup = root.append('g').attr('class', 'edge-labels');
    const nodeGroup = root.append('g').attr('class', 'nodes');

    const zoom = d3.zoom()
      .scaleExtent([0.1, 6])
      .on('zoom', (e) => root.attr('transform', e.transform));
    els.svg.call(zoom);

    // Build link objects (D3 needs source/target refs)
    const links = graph.edges
      .map((e) => ({
        source: e.from,
        target: e.to,
        type: e.type,
        source_note: e.source_note,
      }))
      .filter((l) => nodesById.has(l.source) && nodesById.has(l.target));

    const sizeFor = (n) => Math.max(3, Math.min(18, 3 + Math.sqrt(n.weight || 1) * 2));

    sim = d3.forceSimulation(graph.nodes)
      .force('link', d3.forceLink(links).id((d) => d.name).distance(60).strength(0.4))
      .force('charge', d3.forceManyBody().strength(-90))
      .force('center', d3.forceCenter(width / 2, height / 2))
      .force('collide', d3.forceCollide().radius((d) => sizeFor(d) + 3))
      .alphaDecay(0.04);

    const link = linkGroup.selectAll('line')
      .data(links)
      .enter()
      .append('line')
      .attr('class', 'edge')
      .attr('stroke-width', 1);

    const edgeLabel = labelGroup.selectAll('text')
      .data(links)
      .enter()
      .append('text')
      .attr('class', 'edge-label')
      .style('display', 'none')
      .text((d) => d.type);

    const node = nodeGroup.selectAll('g')
      .data(graph.nodes, (d) => d.name)
      .enter()
      .append('g')
      .attr('class', 'node')
      .call(drag(sim))
      .on('click', (event, d) => {
        event.stopPropagation();
        selectNode(d.name);
      });

    node.append('circle')
      .attr('r', sizeFor)
      .attr('fill', (d) => colourFor(d.type));

    node.append('text')
      .attr('dy', (d) => -sizeFor(d) - 3)
      .text((d) => d.name.length > 28 ? d.name.slice(0, 27) + '…' : d.name)
      .style('display', 'none');

    sim.on('tick', () => {
      link
        .attr('x1', (d) => d.source.x)
        .attr('y1', (d) => d.source.y)
        .attr('x2', (d) => d.target.x)
        .attr('y2', (d) => d.target.y);
      edgeLabel
        .attr('x', (d) => (d.source.x + d.target.x) / 2)
        .attr('y', (d) => (d.source.y + d.target.y) / 2);
      node.attr('transform', (d) => `translate(${d.x},${d.y})`);
    });

    // Pause sim once stable
    sim.on('end', () => { /* native — d3 stops dispatching */ });

    // Label visibility on zoom
    els.svg.on('wheel.labels', () => updateLabelVisibility(root));
    zoom.on('zoom.labels', (e) => updateLabelVisibility(root, e.transform.k));

    // Click empty canvas to deselect
    els.svg.on('click', () => {
      if (selectedNode) {
        selectedNode = null;
        applyFilters();
        hidePanel();
      }
    });

    svgGroups = { root, link, edgeLabel, node };
  }

  function updateLabelVisibility(root, k) {
    if (k == null) {
      const t = d3.zoomTransform(els.svg.node());
      k = t.k;
    }
    root.selectAll('.node text').style('display', k > 1.5 ? null : 'none');
    root.selectAll('.edge-label').style('display', k > 2.5 ? null : 'none');
  }

  function drag(simulation) {
    return d3.drag()
      .on('start', (event, d) => {
        if (!event.active) simulation.alphaTarget(0.3).restart();
        d.fx = d.x; d.fy = d.y;
      })
      .on('drag', (event, d) => { d.fx = event.x; d.fy = event.y; })
      .on('end', (event, d) => {
        if (!event.active) simulation.alphaTarget(0);
        d.fx = null; d.fy = null;
      });
  }

  function selectNode(name) {
    selectedNode = name;
    applyFilters();
    showPanel(name);
  }

  function applyFilters() {
    if (!svgGroups) return;
    const q = els.search.value.trim().toLowerCase();
    const typeFilter = els.typeFilter.value;

    const matches = new Set();
    const visible = new Set();
    for (const n of graph.nodes) {
      const typeOk = !typeFilter || n.type === typeFilter;
      if (!typeOk) continue;
      visible.add(n.name);
      if (q && n.name.toLowerCase().includes(q)) matches.add(n.name);
    }

    let neighbourSet = null;
    if (selectedNode) {
      neighbourSet = new Set([selectedNode]);
      for (const a of (adjacency.get(selectedNode) || [])) neighbourSet.add(a.other);
    }

    svgGroups.node
      .classed('dim', (d) => {
        if (!visible.has(d.name)) return true;
        if (neighbourSet && !neighbourSet.has(d.name)) return true;
        return false;
      })
      .classed('match', (d) => matches.has(d.name))
      .classed('selected', (d) => d.name === selectedNode);

    svgGroups.link
      .classed('dim', (d) => {
        if (!visible.has(d.source.name) || !visible.has(d.target.name)) return true;
        if (neighbourSet && (!neighbourSet.has(d.source.name) || !neighbourSet.has(d.target.name))) return true;
        return false;
      })
      .classed('highlight', (d) => neighbourSet && (d.source.name === selectedNode || d.target.name === selectedNode));

    // Search auto-pan to first match
    if (q && matches.size > 0 && matches.size <= 5) {
      const target = graph.nodes.find((n) => matches.has(n.name));
      if (target && target.x != null) {
        centreOn(target.x, target.y);
      }
    }
  }

  function centreOn(x, y) {
    const w = els.svg.node().clientWidth;
    const h = els.svg.node().clientHeight;
    const t = d3.zoomTransform(els.svg.node());
    const k = Math.max(t.k, 1.6);
    els.svg.transition().duration(400).call(
      d3.zoom().transform,
      d3.zoomIdentity.translate(w / 2 - x * k, h / 2 - y * k).scale(k)
    );
  }

  function showPanel(name) {
    const n = nodesById.get(name);
    if (!n) return;
    els.panel.classList.remove('hidden');
    els.panelName.textContent = n.name;
    els.panelType.textContent = n.type || 'unknown';
    els.panelType.style.background = hexToRgba(colourFor(n.type), 0.15);
    els.panelType.style.color = colourFor(n.type);
    els.panelContext.textContent = n.context || '—';

    const conns = adjacency.get(name) || [];
    els.panelConnCount.textContent = `(${conns.length})`;
    els.panelConnections.innerHTML = conns
      .slice()
      .sort((a, b) => a.other.localeCompare(b.other))
      .map((c) => {
        const other = nodesById.get(c.other);
        const col = colourFor(other?.type);
        return `<li data-name="${escapeAttr(c.other)}">
          <span class="swatch" style="background:${col}"></span>
          <span>${escapeHtml(c.other)}</span>
          <span class="rel">${c.dir === 'out' ? '→' : '←'} ${escapeHtml(c.type || '')}</span>
        </li>`;
      })
      .join('');
    els.panelConnections.querySelectorAll('li').forEach((li) => {
      li.addEventListener('click', () => selectNode(li.dataset.name));
    });

    const sources = n.source_notes || [];
    els.panelSourceCount.textContent = `(${sources.length})`;
    els.panelSources.innerHTML = sources.map((s) => `<li>${escapeHtml(s)}</li>`).join('');
  }

  function hidePanel() {
    els.panel.classList.add('hidden');
  }

  function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function escapeAttr(s) { return escapeHtml(s); }

  function hexToRgba(hex, alpha) {
    if (!hex || !hex.startsWith('#')) return `rgba(122,162,247,${alpha})`;
    const v = hex.replace('#', '');
    const r = parseInt(v.slice(0, 2), 16);
    const g = parseInt(v.slice(2, 4), 16);
    const b = parseInt(v.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  function showLoading(on) {
    els.loading.classList.toggle('hidden', !on);
  }
  function showError(msg) {
    if (!msg) { els.error.classList.add('hidden'); return; }
    els.error.textContent = msg;
    els.error.classList.remove('hidden');
  }

  // ---- events ----
  els.search.addEventListener('input', applyFilters);
  els.typeFilter.addEventListener('change', applyFilters);
  els.refresh.addEventListener('click', () => fetchGraph());
  els.panelClose.addEventListener('click', () => {
    selectedNode = null;
    applyFilters();
    hidePanel();
  });
  window.addEventListener('resize', () => {
    if (sim) {
      const w = els.svg.node().clientWidth;
      const h = els.svg.node().clientHeight;
      sim.force('center', d3.forceCenter(w / 2, h / 2));
      sim.alpha(0.1).restart();
    }
  });

  // ---- go ----
  fetchGraph();
})();
