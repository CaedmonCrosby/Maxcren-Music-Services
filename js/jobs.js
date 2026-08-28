// Job filtering and search functionality
document.addEventListener('DOMContentLoaded', function() {
    const searchInput = document.getElementById('job-search');
    const departmentFilter = document.getElementById('department-filter');
    const locationFilter = document.getElementById('location-filter');
    const typeFilter = document.getElementById('type-filter');
    const roleCards = document.querySelectorAll('.role-card');

    // Levenshtein distance function for fuzzy matching
    function levenshtein(a, b) {
        const matrix = [];
        for (let i = 0; i <= b.length; i++) {
            matrix[i] = [i];
        }
        for (let j = 0; j <= a.length; j++) {
            matrix[0][j] = j;
        }
        for (let i = 1; i <= b.length; i++) {
            for (let j = 1; j <= a.length; j++) {
                if (b.charAt(i - 1) === a.charAt(j - 1)) {
                    matrix[i][j] = matrix[i - 1][j - 1];
                } else {
                    matrix[i][j] = Math.min(
                        matrix[i - 1][j - 1] + 1, // substitution
                        matrix[i][j - 1] + 1,     // insertion
                        matrix[i - 1][j] + 1      // deletion
                    );
                }
            }
        }
        return matrix[b.length][a.length];
    }

    function fuzzyMatch(searchWord, textWords) {
        for (let word of textWords) {
            if (levenshtein(searchWord.toLowerCase(), word.toLowerCase()) <= 1) {
                return true;
            }
        }
        return false;
    }

    function filterJobs() {
        const searchTerm = searchInput.value.toLowerCase().trim();
        const selectedDepartment = departmentFilter.value;
        const selectedLocation = locationFilter.value;
        const selectedType = typeFilter.value;

        roleCards.forEach(card => {
            const title = card.querySelector('h3').textContent.toLowerCase();
            const description = card.querySelector('p').textContent.toLowerCase();
            const department = card.dataset.department;
            const location = card.dataset.location;
            const type = card.dataset.type;

            // Split search term and text into words
            const searchWords = searchTerm.split(/\s+/).filter(word => word.length > 0);
            const titleWords = title.split(/\s+/);
            const descWords = description.split(/\s+/);

            // Check exact matches first, then fuzzy
            let matchesSearch = searchWords.length === 0;
            if (!matchesSearch) {
                matchesSearch = searchWords.every(searchWord => {
                    // Exact match in title or description
                    if (title.includes(searchWord) || description.includes(searchWord)) {
                        return true;
                    }
                    // Fuzzy match in title or description words
                    return fuzzyMatch(searchWord, titleWords) || fuzzyMatch(searchWord, descWords);
                });
            }

            const matchesDepartment = !selectedDepartment || department === selectedDepartment;
            const matchesLocation = !selectedLocation || location === selectedLocation;
            const matchesType = !selectedType || type === selectedType;

            if (matchesSearch && matchesDepartment && matchesLocation && matchesType) {
                card.style.display = 'flex';
            } else {
                card.style.display = 'none';
            }
        });
    }

    // Event listeners — debounce the text input to avoid running
    // O(n×m) Levenshtein on every keystroke.
    let searchDebounceTimer = null;
    searchInput.addEventListener('input', function() {
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(filterJobs, 300);
    });
    departmentFilter.addEventListener('change', filterJobs);
    locationFilter.addEventListener('change', filterJobs);
    typeFilter.addEventListener('change', filterJobs);

    // Initial filter to show all
    filterJobs();
});
