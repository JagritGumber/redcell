// Drops the given files from the page cache, without root: evict FILE...
// Only clean pages that no process maps can go, so it prints `KB_BEFORE KB_AFTER` of what is cached.
#define _GNU_SOURCE
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <unistd.h>
static long cached(int fd, off_t size) {
  if (!size) return 0;
  long page = sysconf(_SC_PAGESIZE), n = (size + page - 1) / page, in = 0;
  void *m = mmap(NULL, size, PROT_READ, MAP_SHARED, fd, 0); if (m == MAP_FAILED) return 0;
  unsigned char *v = malloc(n);
  if (!mincore(m, size, v)) for (long i = 0; i < n; i++) in += v[i] & 1;
  free(v); munmap(m, size); return in * page / 1024;
}
int main(int c, char **v) {
  long before = 0, after = 0; int bad = 0;
  for (int i = 1; i < c; i++) {
    struct stat s; int fd = open(v[i], O_RDONLY);
    if (fd < 0 || fstat(fd, &s)) { bad++; if (fd >= 0) close(fd); continue; }
    before += cached(fd, s.st_size); fdatasync(fd); posix_fadvise(fd, 0, 0, POSIX_FADV_DONTNEED); after += cached(fd, s.st_size); close(fd);
  }
  printf("%ld %ld\n", before, after); return bad > 0;
}
