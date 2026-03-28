// Job filtering and search functionality
document.addEventListener('DOMContentLoaded', function() {
    const searchInput = document.getElementById('job-search');
    const departmentFilter = document.getElementById('department-filter');
    const locationFilter = document.getElementById('location-filter');
    const typeFilter = document.getElementById('type-filter');
    const roleCards = document.querySelectorAll('.role-card');

    function filterJobs() {
        const searchTerm = searchInput.value.toLowerCase();
        const selectedDepartment = departmentFilter.value;
        const selectedLocation = locationFilter.value;
        const selectedType = typeFilter.value;

        roleCards.forEach(card => {
            const title = card.querySelector('h3').textContent.toLowerCase();
            const description = card.querySelector('p').textContent.toLowerCase();
            const department = card.dataset.department;
            const location = card.dataset.location;
            const type = card.dataset.type;

            const matchesSearch = title.includes(searchTerm) || description.includes(searchTerm);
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