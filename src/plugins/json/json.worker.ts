import { processJob, type Job } from './jobs'

self.onmessage = ({ data }: MessageEvent<Job>) => {
  self.postMessage(processJob(data))
}
