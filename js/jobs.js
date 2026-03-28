// Job filtering and search functionality
document.addEventListener('DOMContentLoaded', function() {
    const searchInput = document.getElementById('job-search');
    const departmentFilter = document.getElementById('department-filter');
    const locationFilter = document.getElementById('location-filter');
    const typeFilter = document.getElementById('type-filter');
    const roleCards = document.querySelectorAll('.role-card');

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

            // Improved search: check if any word in search term is in title or description
            const searchWords = searchTerm.split(/\s+/).filter(word => word.length > 0);
            const matchesSearch = searchWords.length === 0 || searchWords.some(word => 
                title.includes(word) || description.includes(word)
            );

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

    // Event listeners
    searchInput.addEventListener('input', filterJobs);
    departmentFilter.addEventListener('change', filterJobs);
    locationFilter.addEventListener('change', filterJobs);
    typeFilter.addEventListener('change', filterJobs);

    // Initial filter to show all
    filterJobs();
});