const API_BASE_URL = 'http://localhost:8000/api/usage';
let usageChart = null;

// DOM Elements
const totalCostEl = document.getElementById('total-cost');
const totalTokensEl = document.getElementById('total-tokens');
const totalRequestsEl = document.getElementById('total-requests');
const historyTbody = document.getElementById('history-tbody');
const refreshBtn = document.getElementById('refresh-btn');

// Formatters
const formatCurrency = (value) => {
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 4,
        maximumFractionDigits: 6
    }).format(value);
};

const formatNumber = (value) => {
    return new Intl.NumberFormat('en-US').format(value);
};

const formatDate = (dateString) => {
    const date = new Date(dateString + 'Z'); // SQLite UTC time
    return date.toLocaleString('tr-TR', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    });
};

// Fetch Summary Data
async function fetchSummary() {
    try {
        const response = await fetch(`${API_BASE_URL}/summary`);
        if (!response.ok) throw new Error('Failed to fetch summary');
        const data = await response.json();
        
        totalCostEl.textContent = formatCurrency(data.total_cost);
        totalTokensEl.textContent = formatNumber(data.total_tokens);
        totalRequestsEl.textContent = formatNumber(data.total_requests);
        
        // Add subtle animation
        [totalCostEl, totalTokensEl, totalRequestsEl].forEach(el => {
            el.style.animation = 'none';
            el.offsetHeight; // trigger reflow
            el.style.animation = 'pulse 0.5s ease-out';
        });
        
    } catch (error) {
        console.error('Error fetching summary:', error);
        totalCostEl.textContent = 'Error';
    }
}

// Fetch History Data
async function fetchHistory() {
    try {
        const response = await fetch(`${API_BASE_URL}/history?limit=20`);
        if (!response.ok) throw new Error('Failed to fetch history');
        const data = await response.json();
        
        updateTable(data);
        updateChart(data);
        
    } catch (error) {
        console.error('Error fetching history:', error);
    }
}

// Update Table
function updateTable(data) {
    historyTbody.innerHTML = '';
    
    if (data.length === 0) {
        historyTbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: var(--text-secondary);">No data available yet</td></tr>';
        return;
    }
    
    data.forEach(row => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${formatDate(row.timestamp)}</td>
            <td class="query-cell" title="${row.query}">${row.query}</td>
            <td><span style="background: rgba(255,255,255,0.1); padding: 2px 6px; border-radius: 4px; font-size: 0.8rem;">${row.model_name}</span></td>
            <td>${formatNumber(row.input_tokens)}</td>
            <td>${formatNumber(row.output_tokens)}</td>
            <td class="cost-cell">${formatCurrency(row.total_cost)}</td>
        `;
        historyTbody.appendChild(tr);
    });
}

// Update Chart
function updateChart(data) {
    // Reverse data so oldest is first for the chart
    const chartData = [...data].reverse();
    
    const labels = chartData.map(d => formatDate(d.timestamp).split(' ')[1]); // Just time
    const inputTokens = chartData.map(d => d.input_tokens);
    const outputTokens = chartData.map(d => d.output_tokens);
    
    if (usageChart) {
        usageChart.destroy();
    }
    
    const ctx = document.getElementById('usageChart').getContext('2d');
    
    // Set global chart defaults for dark theme
    Chart.defaults.color = '#adb5bd';
    Chart.defaults.font.family = "'Outfit', sans-serif";
    
    usageChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [
                {
                    label: 'Input Tokens',
                    data: inputTokens,
                    backgroundColor: 'rgba(59, 130, 246, 0.7)',
                    borderColor: '#3b82f6',
                    borderWidth: 1,
                    borderRadius: 4
                },
                {
                    label: 'Output Tokens',
                    data: outputTokens,
                    backgroundColor: 'rgba(139, 92, 246, 0.7)',
                    borderColor: '#8b5cf6',
                    borderWidth: 1,
                    borderRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                x: {
                    stacked: true,
                    grid: {
                        color: 'rgba(255, 255, 255, 0.05)'
                    }
                },
                y: {
                    stacked: true,
                    grid: {
                        color: 'rgba(255, 255, 255, 0.05)'
                    }
                }
            },
            plugins: {
                tooltip: {
                    mode: 'index',
                    intersect: false,
                    backgroundColor: 'rgba(15, 17, 26, 0.9)',
                    titleColor: '#fff',
                    bodyColor: '#adb5bd',
                    borderColor: 'rgba(255, 255, 255, 0.1)',
                    borderWidth: 1
                },
                legend: {
                    position: 'top',
                }
            }
        }
    });
}

// Add simple CSS animation dynamically
const style = document.createElement('style');
style.textContent = `
    @keyframes pulse {
        0% { transform: scale(1); }
        50% { transform: scale(1.05); color: #fff; }
        100% { transform: scale(1); }
    }
`;
document.head.appendChild(style);

// Initialization
function init() {
    fetchSummary();
    fetchHistory();
    
    refreshBtn.addEventListener('click', () => {
        const originalText = refreshBtn.textContent;
        refreshBtn.textContent = '🔄 Loading...';
        
        Promise.all([fetchSummary(), fetchHistory()]).then(() => {
            setTimeout(() => {
                refreshBtn.textContent = originalText;
            }, 300);
        });
    });
}

// Start
init();
