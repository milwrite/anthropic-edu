(function () {
  "use strict";

  var DATA_BASE = window.TERM_BUCKET_DATA_BASE || "../assets/data/pandemic-term-buckets/";
  var PALETTE = ["#5477c4", "#cc6f47", "#71b436", "#b8a037", "#bd569b", "#7a828f"];
  var charts = {};
  var state = {
    activeView: "overview",
    bucket: null,
    search: "",
    data: {},
    manifest: null
  };

  function $(selector) {
    return document.querySelector(selector);
  }

  function $all(selector) {
    return Array.from(document.querySelectorAll(selector));
  }

  function fmt(value, digits) {
    if (value === null || value === undefined || value === "") return "new";
    if (typeof value === "number") {
      return value.toLocaleString(undefined, {
        maximumFractionDigits: digits === undefined ? 2 : digits
      });
    }
    return String(value);
  }

  function pct(value) {
    if (value === null || value === undefined || value === "") return "";
    return (Number(value) * 100).toFixed(1) + "%";
  }

  function sortBy(rows, key, desc) {
    return rows.slice().sort(function (a, b) {
      var av = a[key] === null || a[key] === undefined ? -Infinity : a[key];
      var bv = b[key] === null || b[key] === undefined ? -Infinity : b[key];
      return desc ? bv - av : av - bv;
    });
  }

  function cleanLabel(label) {
    var text = String(label || "");
    var labels = {
      "Administrative and platform infrastructure": "Admin + platforms",
      "Public health and campus access": "Health + access",
      "Remote instruction and course modality": "Remote instruction",
      "Remote exams and surveillance": "Remote exams",
      "Advising, registration, transfer, and gateway courses": "Advising + registration",
      "International, immigration, multilingual, race, gender, and belonging": "Belonging + identity",
      "AI, authorship, and educational technology": "AI + authorship",
      "Accessibility, disability, and accommodations": "Accessibility",
      "Trust, moderation, scams, and peer repair": "Trust + repair",
      "Safety, security, and public conflict": "Safety + conflict",
      "Grading, relief, and basic needs": "Grading + basic needs",
      "Material conditions and housing": "Material + housing",
      "Campus services and daily logistics": "Services + logistics",
      "Food, transit, and commuting": "Food + transit",
      "Labor, underfunding, and austerity": "Labor + austerity",
      "Student group chats and peer networks": "Student networks",
      "Campus climate, religion, and public identity": "Campus climate",
      "Later culture and method controls": "Later culture"
    };
    return labels[text] || text.replace(" and ", " + ");
  }

  function escapeHtml(value) {
    return String(value === null || value === undefined ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function renderChart(id, options) {
    var el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = "";
    if (!window.frappe || !window.frappe.Chart) {
      el.innerHTML = "<p class=\"tb-status\">Frappe Charts did not load.</p>";
      return;
    }
    charts[id] = new window.frappe.Chart(el, options);
  }

  function renderTable(id, rows, columns, limit) {
    var el = document.getElementById(id);
    if (!el) return;
    var view = rows.slice(0, limit || rows.length);
    var head = columns.map(function (col) { return "<th>" + escapeHtml(col.label) + "</th>"; }).join("");
    var body = view.map(function (row) {
      return "<tr>" + columns.map(function (col) {
        var value = col.format ? col.format(row[col.key]) : row[col.key];
        return "<td>" + escapeHtml(value) + "</td>";
      }).join("") + "</tr>";
    }).join("");
    el.innerHTML = "<table class=\"tb-table\"><thead><tr>" + head + "</tr></thead><tbody>" + body + "</tbody></table>";
  }

  function datasetUrl(name) {
    return DATA_BASE + state.manifest.datasets[name].json;
  }

  function fetchJson(url) {
    return fetch(url).then(function (response) {
      if (!response.ok) throw new Error(url + " returned " + response.status);
      return response.json();
    });
  }

  function hydrateKpis() {
    var summary = state.manifest.summary || {};
    $("#kpi-records").textContent = fmt(summary.pre_total + summary.post_total, 0);
    $("#kpi-terms").textContent = fmt(summary.term_count, 0);
    $("#kpi-buckets").textContent = fmt(summary.bucket_count, 0);
    $("#kpi-matched").textContent = fmt(summary.unique_matched_records, 0);
    $("#run-id").textContent = state.manifest.run_id;
  }

  function hydrateControls() {
    var select = $("#bucket-select");
    var buckets = state.data.bucket_summary.map(function (row) { return row.bucket; });
    state.bucket = state.bucket || buckets[0];
    select.innerHTML = buckets.map(function (bucket) {
      return "<option value=\"" + escapeHtml(bucket) + "\">" + escapeHtml(cleanLabel(bucket)) + "</option>";
    }).join("");
    select.value = state.bucket;
    select.addEventListener("change", function () {
      state.bucket = select.value;
      renderActiveView();
    });
    $("#term-search").addEventListener("input", function (event) {
      state.search = event.target.value.toLowerCase();
      if (state.activeView === "terms") renderTerms();
    });
    $all(".tb-tab").forEach(function (tab) {
      tab.addEventListener("click", function () {
        state.activeView = tab.dataset.view;
        $all(".tb-tab").forEach(function (button) {
          button.setAttribute("aria-selected", String(button === tab));
        });
        $all(".tb-view").forEach(function (view) {
          view.hidden = view.id !== "view-" + state.activeView;
        });
        renderActiveView();
      });
    });
  }

  function renderOverview() {
    var buckets = sortBy(state.data.bucket_summary, "post_per_10k", true);
    var chartBuckets = buckets.slice(0, 12);
    renderChart("chart-bucket-rates", {
      title: "",
      data: {
        labels: chartBuckets.map(function (row) { return cleanLabel(row.bucket); }),
        datasets: [
          { name: "Post", values: chartBuckets.map(function (row) { return row.post_per_10k; }) },
          { name: "Pre", values: chartBuckets.map(function (row) { return row.pre_per_10k; }) }
        ]
      },
      type: "bar",
      height: 430,
      colors: [PALETTE[0], PALETTE[1]],
      axisOptions: { xIsSeries: true }
    });

    var bursts = sortBy(state.data.bucket_burst_diagnostics, "peak_per_10k", true);
    renderChart("chart-bursts", {
      data: {
        labels: bursts.map(function (row) { return cleanLabel(row.bucket); }),
        datasets: [{ name: "Peak per 10k", values: bursts.map(function (row) { return row.peak_per_10k; }) }]
      },
      type: "bar",
      height: 360,
      colors: [PALETTE[3]]
    });

    renderTable("table-buckets", buckets, [
      { key: "bucket", label: "Bucket", format: cleanLabel },
      { key: "pre_count", label: "Pre records", format: fmt },
      { key: "post_count", label: "Post records", format: fmt },
      { key: "pre_per_10k", label: "Pre per 10k", format: fmt },
      { key: "post_per_10k", label: "Post per 10k", format: fmt },
      { key: "rate_ratio", label: "Lift", format: fmt }
    ]);
  }

  function renderTime() {
    var quarters = state.data.bucket_quarterly_rates
      .filter(function (row) { return row.bucket === state.bucket; })
      .sort(function (a, b) { return String(a.quarter).localeCompare(String(b.quarter)); });
    renderChart("chart-quarterly", {
      data: {
        labels: quarters.map(function (row) { return row.quarter; }),
        datasets: [{ name: cleanLabel(state.bucket), values: quarters.map(function (row) { return row.records_per_10k; }) }]
      },
      type: "line",
      height: 360,
      colors: [PALETTE[0]],
      lineOptions: { regionFill: 1, hideDots: 1 }
    });

    var monthly = state.data.bucket_monthly_rates
      .filter(function (row) { return row.bucket === state.bucket; })
      .sort(function (a, b) { return String(a.month).localeCompare(String(b.month)); });
    renderChart("chart-monthly", {
      data: {
        labels: monthly.map(function (row) { return row.month; }),
        datasets: [{ name: "Monthly", values: monthly.map(function (row) { return row.records_per_10k; }) }]
      },
      type: "line",
      height: 360,
      colors: [PALETTE[1]],
      lineOptions: { regionFill: 1, hideDots: 1 }
    });

    renderTable("table-bursts", sortBy(state.data.bucket_burst_diagnostics, "peak_per_10k", true), [
      { key: "bucket", label: "Bucket", format: cleanLabel },
      { key: "baseline_median_per_10k", label: "Baseline", format: fmt },
      { key: "peak_period", label: "Peak" },
      { key: "peak_per_10k", label: "Peak per 10k", format: fmt },
      { key: "peak_to_baseline_ratio", label: "Peak/base", format: fmt }
    ]);
  }

  function renderSubreddits() {
    var rows = sortBy(state.data.bucket_subreddit_rates.filter(function (row) {
      return row.bucket === state.bucket && row.period === "post";
    }), "records_per_10k", true);
    renderChart("chart-subreddits", {
      data: {
        labels: rows.map(function (row) { return row.subreddit; }),
        datasets: [{ name: "Post per 10k", values: rows.map(function (row) { return row.records_per_10k; }) }]
      },
      type: "bar",
      height: 330,
      colors: [PALETTE[2]]
    });

    var typeRows = state.data.bucket_record_type_rates
      .filter(function (row) { return row.bucket === state.bucket; })
      .sort(function (a, b) { return String(a.record_type + a.period).localeCompare(String(b.record_type + b.period)); });
    renderChart("chart-record-types", {
      data: {
        labels: typeRows.map(function (row) { return row.record_type + " " + row.period; }),
        datasets: [{ name: "Per 10k", values: typeRows.map(function (row) { return row.records_per_10k; }) }]
      },
      type: "bar",
      height: 330,
      colors: [PALETTE[4]]
    });

    renderTable("table-concentration", state.data.bucket_concentration_by_subreddit_year
      .filter(function (row) { return row.bucket === state.bucket; })
      .sort(function (a, b) { return b.year - a.year; }), [
        { key: "year", label: "Year" },
        { key: "bucket_records", label: "Records", format: fmt },
        { key: "active_subreddits", label: "Subreddits", format: fmt },
        { key: "top_subreddit", label: "Top subreddit" },
        { key: "top_subreddit_share", label: "Top share", format: pct },
        { key: "subreddit_hhi", label: "HHI", format: fmt }
      ]);
  }

  function renderTerms() {
    var rows = state.data.term_summary.filter(function (row) {
      return row.bucket === state.bucket &&
        (!state.search || String(row.term).toLowerCase().indexOf(state.search) > -1);
    });
    var top = sortBy(rows, "post_per_10k", true).slice(0, 18);
    renderChart("chart-terms", {
      data: {
        labels: top.map(function (row) { return row.term; }),
        datasets: [{ name: "Post per 10k", values: top.map(function (row) { return row.post_per_10k; }) }]
      },
      type: "bar",
      height: 420,
      colors: [PALETTE[0]]
    });
    renderTable("table-terms", sortBy(rows, "post_per_10k", true), [
      { key: "term", label: "Term" },
      { key: "pre_count", label: "Pre", format: fmt },
      { key: "post_count", label: "Post", format: fmt },
      { key: "post_per_10k", label: "Post per 10k", format: fmt },
      { key: "rate_ratio", label: "Lift", format: fmt },
      { key: "first_date", label: "First date" },
      { key: "top_post_subreddits", label: "Top post subreddits" }
    ], 80);
  }

  function renderContext() {
    var context = state.data.term_context_counts
      .filter(function (row) { return row.bucket === state.bucket && row.period === "post"; })
      .reduce(function (acc, row) {
        acc[row.context_label] = (acc[row.context_label] || 0) + row.match_records;
        return acc;
      }, {});
    var contextRows = Object.keys(context).map(function (label) {
      return { label: label, records: context[label] };
    });
    contextRows = sortBy(contextRows, "records", true).slice(0, 16);
    renderChart("chart-context", {
      data: {
        labels: contextRows.map(function (row) { return row.label; }),
        datasets: [{ name: "Records", values: contextRows.map(function (row) { return row.records; }) }]
      },
      type: "bar",
      height: 360,
      colors: [PALETTE[3]]
    });

    var overlaps = sortBy(state.data.bucket_overlap_rates.filter(function (row) {
      return row.period === "post" && (row.left_bucket === state.bucket || row.right_bucket === state.bucket);
    }), "overlap_records", true).slice(0, 14);
    renderChart("chart-overlap", {
      data: {
        labels: overlaps.map(function (row) {
          return cleanLabel(row.left_bucket === state.bucket ? row.right_bucket : row.left_bucket);
        }),
        datasets: [{ name: "Overlap records", values: overlaps.map(function (row) { return row.overlap_records; }) }]
      },
      type: "bar",
      height: 360,
      colors: [PALETTE[1]]
    });

    renderTable("table-context-pairs", sortBy(state.data.context_cooccurrence_counts, "records", true), [
      { key: "left_context", label: "Context A" },
      { key: "right_context", label: "Context B" },
      { key: "period", label: "Period" },
      { key: "records", label: "Records", format: fmt }
    ], 60);
  }

  function renderControls() {
    var controls = sortBy(state.data.control_term_summary, "post_per_10k", true);
    renderChart("chart-controls", {
      data: {
        labels: controls.map(function (row) { return row.term; }),
        datasets: [{ name: "Post per 10k", values: controls.map(function (row) { return row.post_per_10k; }) }]
      },
      type: "bar",
      height: 330,
      colors: [PALETTE[5]]
    });

    var candidates = state.data.candidate_terms.filter(function (row) {
      return !row.already_in_dictionary_label;
    }).slice(0, 24);
    renderChart("chart-candidates", {
      data: {
        labels: candidates.slice(0, 14).map(function (row) { return row.candidate_term; }),
        datasets: [{ name: "Post per 10k", values: candidates.slice(0, 14).map(function (row) { return row.post_per_10k; }) }]
      },
      type: "bar",
      height: 330,
      colors: [PALETTE[4]]
    });

    renderTable("table-candidates", candidates, [
      { key: "candidate_term", label: "Candidate" },
      { key: "pre_records", label: "Pre", format: fmt },
      { key: "post_records", label: "Post", format: fmt },
      { key: "post_per_10k", label: "Post per 10k", format: fmt },
      { key: "strict_zero_before", label: "Zero before" },
      { key: "first_date", label: "First date" },
      { key: "top_post_subreddits", label: "Top subreddits" },
      { key: "top_subreddit_post_share", label: "Top share", format: pct }
    ], 80);
  }

  function renderDownloads() {
    var el = $("#download-list");
    var entries = Object.keys(state.manifest.datasets).sort().map(function (key) {
      var item = state.manifest.datasets[key];
      return "<a href=\"" + escapeHtml(DATA_BASE + item.csv) + "\"><strong>" + escapeHtml(key) + "</strong><span>" + escapeHtml(fmt(item.rows, 0)) + " rows</span></a>";
    });
    el.innerHTML = entries.join("");
  }

  function renderActiveView() {
    if (state.activeView === "overview") renderOverview();
    if (state.activeView === "time") renderTime();
    if (state.activeView === "subreddits") renderSubreddits();
    if (state.activeView === "terms") renderTerms();
    if (state.activeView === "context") renderContext();
    if (state.activeView === "controls") renderControls();
    if (state.activeView === "downloads") renderDownloads();
  }

  function init() {
    fetchJson(DATA_BASE + "manifest.json")
      .then(function (manifest) {
        state.manifest = manifest;
        var names = Object.keys(manifest.datasets);
        return Promise.all(names.map(function (name) {
          return fetchJson(datasetUrl(name)).then(function (rows) {
            state.data[name] = rows;
          });
        }));
      })
      .then(function () {
        hydrateKpis();
        hydrateControls();
        renderActiveView();
        $("#load-status").textContent = "Loaded aggregate datasets from " + state.manifest.run_id + ".";
      })
      .catch(function (error) {
        $("#load-status").textContent = "Could not load chart data: " + error.message;
      });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
